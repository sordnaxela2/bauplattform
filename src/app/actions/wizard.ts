"use server";
import { asc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { withActor, str } from "./_util";
import { requireUserAction } from "@/lib/authz";
import { invalid } from "@/lib/errors";
import { createDraft, saveDraft, generateDraftBoq, publishDraft, loadDraft, duplicateDraftFromTender, type DraftData } from "@/modules/tenders/service";
import { storeUpload, deleteDocument } from "@/modules/documents/service";
import { suggestTrades } from "@/modules/ai/provider";

const MODES = ["guided", "professional", "ai"] as const;

/** Startet einen neuen Entwurf und springt in den Wizard. Optional vorausgewähltes Gewerk bzw. Beschreibung. */
export async function startDraftAction(fd: FormData) {
  const user = await requireUserAction();
  const actor = { userId: user.id, orgId: user.org.id, role: user.role };
  const mode = (MODES as readonly string[]).includes(str(fd, "mode")) ? (str(fd, "mode") as (typeof MODES)[number]) : "guided";
  const projectId = str(fd, "projectId") || null;
  if (projectId) {
    const p = await db.query.projects.findFirst({ where: eq(schema.projects.id, projectId) });
    if (!p || p.organizationId !== actor.orgId) throw invalid("Projekt nicht gefunden.");
  }
  const d = await createDraft(actor, mode, projectId);
  const patch: Partial<DraftData> = {};
  const gewerk = str(fd, "gewerk");
  if (gewerk) {
    const t = await db.query.trades.findFirst({ where: eq(schema.trades.key, gewerk) });
    if (t) { patch.tradeIds = [t.id]; patch.scope = "single"; patch.projectKind = "einzelgewerk"; }
  }
  const text = str(fd, "text");
  if (text) patch.aiPrompt = text.slice(0, 4000);
  if (Object.keys(patch).length) await saveDraft(actor, d.id, patch);
  redirect(`/app/neu/${d.id}${mode === "ai" ? "?schritt=ki" : ""}`);
}

export async function duplicateTenderAction(tenderId: string) {
  return withActor(async (a) => (await duplicateDraftFromTender(a, tenderId)).id);
}

/** Autosave des Wizards: Patch wird serverseitig auf erlaubte Abschnitte begrenzt. */
const ALLOWED: (keyof DraftData)[] = ["projectKind", "propertyType", "projectMode", "projectId", "scope", "tradeIds", "answers", "sources", "project", "visibility", "terms", "publication", "aiPrompt"];
export async function saveDraftAction(draftId: string, patch: Partial<DraftData>, step?: string) {
  return withActor(async (a) => {
    const clean: Partial<DraftData> = {};
    for (const k of ALLOWED) if (k in patch) (clean as Record<string, unknown>)[k] = (patch as Record<string, unknown>)[k];
    if (clean.tradeIds) {
      if (!Array.isArray(clean.tradeIds) || clean.tradeIds.length > 25) throw invalid("Ungültige Gewerkeauswahl.");
      const valid = new Set((await db.select({ id: schema.trades.id }).from(schema.trades)).map((t) => t.id));
      clean.tradeIds = clean.tradeIds.filter((t) => valid.has(t));
    }
    if (clean.projectId) {
      const p = await db.query.projects.findFirst({ where: eq(schema.projects.id, clean.projectId) });
      if (!p || p.organizationId !== a.orgId) throw invalid("Projekt nicht gefunden.");
    }
    if (JSON.stringify(clean).length > 200_000) throw invalid("Entwurf zu groß.");
    await saveDraft(a, draftId, clean, step);
  });
}

export async function generateBoqAction(draftId: string, replace: boolean) {
  return withActor(async (a) => generateDraftBoq(a, draftId, { replace }), "Leistungsverzeichnis wurde aus Ihren Angaben erstellt.");
}

export async function publishDraftAction(draftId: string, asDraft: boolean) {
  return withActor(async (a) => {
    const ids = await publishDraft(a, draftId, { asDraft });
    return ids;
  });
}

export async function uploadDraftDocumentAction(draftId: string, fd: FormData) {
  return withActor(async (a) => {
    await loadDraft(a, draftId);
    const files = fd.getAll("file").filter((f): f is File => f instanceof File && f.size > 0);
    if (!files.length) throw invalid("Bitte mindestens eine Datei auswählen.");
    for (const f of files.slice(0, 10)) await storeUpload(a, f, { draftId, category: str(fd, "category") || "sonstiges", sharedWithBidders: fd.get("shared") !== "no" });
  }, "Hochgeladen.");
}

export async function deleteDocumentAction(documentId: string) {
  return withActor(async (a) => deleteDocument(a, documentId));
}

export async function suggestTradesAction(text: string) {
  return withActor(async (a) => {
    if (text.trim().length < 10) throw invalid("Bitte beschreiben Sie Ihr Vorhaben in mindestens einem Satz.");
    const trades = await db.select({ id: schema.trades.id, key: schema.trades.key, name: schema.trades.name, keywords: schema.trades.keywords }).from(schema.trades).where(eq(schema.trades.active, true)).orderBy(asc(schema.trades.sortOrder));
    const usable = trades.filter((t) => !t.key.startsWith("_"));
    const s = await suggestTrades(a, text, usable);
    return { ...s, trades: s.tradeKeys.map((k) => usable.find((t) => t.key === k)!).filter(Boolean).map((t) => ({ id: t.id, key: t.key, name: t.name })) };
  });
}
