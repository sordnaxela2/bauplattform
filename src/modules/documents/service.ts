import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { and, eq, max } from "drizzle-orm";
import { db, schema } from "@/db";
import { invalid, notFound } from "@/lib/errors";
import { randomToken, sha256 } from "@/lib/hash";
import type { Actor } from "@/lib/actor";
import { canViewTenderDetails } from "@/modules/tenders/access";

/**
 * Dokumentenablage. Lokal im Dateisystem (STORAGE_DIR), produktiv austauschbar gegen S3/Supabase Storage.
 * Hochgeladene Dateien gelten als nicht vertrauenswürdig: Typ wird über Magic Bytes geprüft (nicht nur Endung),
 * Dateien werden nie inline als HTML ausgeliefert und nie ausgeführt.
 */
const ROOT = path.resolve(/*turbopackIgnore: true*/ process.env.STORAGE_DIR ?? "./storage");
/** Speicherpfad; Schlüssel werden nur serverseitig erzeugt (orgId/zufälliges Token), Traversal ausgeschlossen. */
export function fullPath(key: string) {
  if (!/^[0-9a-f-]{36}(\/[A-Za-z0-9_-]+)?$/.test(key)) throw new Error("Ungültiger Speicherschlüssel");
  return path.join(/*turbopackIgnore: true*/ ROOT, key);
}
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

const SIGNATURES: { mime: string; ext: string[]; test: (b: Buffer) => boolean }[] = [
  { mime: "application/pdf", ext: ["pdf"], test: (b) => b.subarray(0, 5).toString() === "%PDF-" },
  { mime: "image/png", ext: ["png"], test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: "image/jpeg", ext: ["jpg", "jpeg"], test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: "image/webp", ext: ["webp"], test: (b) => b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP" },
  // XLSX/DOCX sind ZIP-Container
  { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ext: ["xlsx"], test: (b) => b[0] === 0x50 && b[1] === 0x4b },
  { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ext: ["docx"], test: (b) => b[0] === 0x50 && b[1] === 0x4b },
  { mime: "application/vnd.ms-excel", ext: ["xls"], test: (b) => b.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0])) },
  // DWG/DXF/GAEB (X83/X84 = XML) und CSV: textbasiert bzw. proprietär – nur Endung + kein HTML-Inhalt
  { mime: "application/acad", ext: ["dwg"], test: (b) => b.subarray(0, 4).toString() === "AC10" },
  { mime: "application/dxf", ext: ["dxf"], test: (b) => !looksLikeHtml(b) },
  { mime: "application/xml", ext: ["x83", "x84", "x86", "xml"], test: (b) => !looksLikeHtml(b) },
  { mime: "text/csv", ext: ["csv"], test: (b) => !looksLikeHtml(b) },
];
function looksLikeHtml(b: Buffer) { return /<\s*(script|html|iframe|svg)/i.test(b.subarray(0, 4096).toString("utf8")); }

export const ACCEPTED_EXT = SIGNATURES.flatMap((s) => s.ext);
export const DOC_CATEGORIES: [string, string][] = [
  ["grundriss", "Grundriss / Plan"], ["schnitt", "Schnitt / Ansicht"], ["foto", "Foto"], ["lv", "Leistungsverzeichnis"], ["statik", "Statik"],
  ["brandschutz", "Brandschutzkonzept"], ["bauantrag", "Baugenehmigung"], ["vertrag", "Vertrag"], ["aufmass", "Aufmaß"], ["sonstiges", "Sonstiges"],
];

export function detectType(fileName: string, buf: Buffer) {
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  const sig = SIGNATURES.find((s) => s.ext.includes(ext));
  if (!sig) throw invalid(`Dateityp .${ext} wird nicht unterstützt. Erlaubt: ${ACCEPTED_EXT.join(", ")}.`);
  if (!sig.test(buf)) throw invalid(`Der Inhalt von „${fileName}“ passt nicht zur Dateiendung.`);
  return sig.mime;
}

export const safeName = (n: string) => n.replace(/[^\p{L}\p{N}._ -]/gu, "_").slice(0, 160) || "datei";

export async function storeUpload(actor: Actor, file: File, target: { draftId?: string; projectId?: string; tenderId?: string; category?: string; sharedWithBidders?: boolean }) {
  if (!file || file.size === 0) throw invalid("Bitte eine Datei auswählen.");
  if (file.size > MAX_UPLOAD_BYTES) throw invalid("Die Datei ist größer als 20 MB.");
  const buf = Buffer.from(await file.arrayBuffer());
  const mime = detectType(file.name, buf);
  const key = `${actor.orgId}/${randomToken()}`;
  await mkdir(fullPath(actor.orgId), { recursive: true });
  await writeFile(fullPath(key), buf);
  return db.transaction(async (tx) => {
    const [doc] = await tx.insert(schema.documents).values({
      organizationId: actor.orgId, draftId: target.draftId ?? null, projectId: target.projectId ?? null, tenderId: target.tenderId ?? null,
      category: target.category ?? "sonstiges", name: safeName(file.name), sharedWithBidders: target.sharedWithBidders ?? true,
    }).returning();
    await tx.insert(schema.documentVersions).values({ documentId: doc.id, version: 1, storageKey: key, mimeType: mime, sizeBytes: buf.length, sha256: sha256(buf), uploadedById: actor.userId });
    return doc;
  });
}

export async function deleteDocument(actor: Actor, documentId: string) {
  const r = await db.delete(schema.documents).where(and(eq(schema.documents.id, documentId), eq(schema.documents.organizationId, actor.orgId))).returning();
  if (!r.length) throw notFound("Dokument nicht gefunden.");
}

/** Download nur für Eigentümer-Organisation, Projektbeteiligte bzw. berechtigte Bieter. */
export async function readDocumentForOrg(orgId: string, documentId: string) {
  const doc = await db.query.documents.findFirst({ where: eq(schema.documents.id, documentId) });
  if (!doc) throw notFound();
  let allowed = doc.organizationId === orgId;
  if (!allowed && doc.tenderId && doc.sharedWithBidders) {
    const t = await db.query.tenders.findFirst({ where: eq(schema.tenders.id, doc.tenderId) });
    allowed = !!t && (await canViewTenderDetails(orgId, t));
  }
  if (!allowed && doc.projectId) {
    const pm = await db.query.projectMembers.findFirst({ where: and(eq(schema.projectMembers.projectId, doc.projectId), eq(schema.projectMembers.organizationId, orgId)) });
    allowed = !!pm;
  }
  if (!allowed) throw notFound();
  const [{ v }] = await db.select({ v: max(schema.documentVersions.version) }).from(schema.documentVersions).where(eq(schema.documentVersions.documentId, doc.id));
  const ver = await db.query.documentVersions.findFirst({ where: and(eq(schema.documentVersions.documentId, doc.id), eq(schema.documentVersions.version, v ?? 1)) });
  if (!ver) throw notFound();
  const buf = await readFile(fullPath(ver.storageKey));
  return { doc, ver, buf };
}
