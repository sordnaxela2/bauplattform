import "server-only";
import { mkdir, writeFile, rm } from "node:fs/promises";
import { and, eq, gt, inArray, lt } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Actor } from "@/lib/actor";
import { assertCan } from "@/lib/actor";
import { audit } from "@/lib/audit";
import { invalid, notFound } from "@/lib/errors";
import { randomToken, sha256 } from "@/lib/hash";
import { centroidForPostalCode } from "@/db/catalog";
import { pruneAnswers, validateAnswers, type Answers } from "@/modules/questionnaire/engine";
import { loadQuestionnaire } from "@/modules/questionnaire/repo";
import { detectType, fullPath, safeName } from "@/modules/documents/service";
import { draftCompleteness, generateDraftBoq, publishDraft, type DraftData } from "@/modules/tenders/service";

/**
 * Auftrag vor Registrierung.
 * Gäste stellen Leistung, Fragen, Beschreibung, Fotos, Termin und Ort zusammen, ohne ein Konto zu haben.
 * Erst im letzten Schritt registrieren sie sich oder melden sich an; dann wird der Gastentwurf übernommen.
 * Sicherheit: Zugriff nur über ein zufälliges Token (Cookie), in der DB liegt nur dessen Hash. Keine personenbezogenen
 * Daten vor der Registrierung außer dem, was der Gast selbst in die Beschreibung schreibt. Ablauf nach 30 Tagen.
 */

export const GUEST_TTL_DAYS = 30;
export const GUEST_MAX_FILES = 6;
/** Höchstzahl Leistungen je Auftrag (Pakete wie „Planung Neubau“ umfassen bis zu 7). */
export const GUEST_MAX_TRADES = 12;
export const GUEST_MAX_FILE_BYTES = 10 * 1024 * 1024;
/** Gäste dürfen nur Fotos und PDFs hochladen (keine Office-/CAD-Dateien vor der Registrierung). */
const GUEST_MIME = ["application/pdf", "image/png", "image/jpeg", "image/webp"];

export const GUEST_STEPS = ["leistung", "fragen", "beschreibung", "termin", "ort", "konto"] as const;
export type GuestStep = (typeof GUEST_STEPS)[number];

export const TIMINGS: [string, string, string][] = [
  ["asap", "So schnell wie möglich", "Start innerhalb der nächsten 2 Wochen"],
  ["1-3m", "In 1 bis 3 Monaten", ""],
  ["3m+", "In mehr als 3 Monaten", ""],
  ["date", "Zu einem bestimmten Termin", "Start- und Enddatum angeben"],
  ["flexible", "Zeitlich flexibel", ""],
];

export type GuestFile = { key: string; name: string; mime: string; size: number; sha256: string };
export type GuestData = {
  tradeIds?: string[];
  answers?: Record<string, Answers>;
  sources?: Record<string, Record<string, string>>;
  aiPrompt?: string;
  job?: { title?: string; description?: string };
  timing?: { when?: string; startDate?: string; endDate?: string };
  place?: { postalCode?: string; city?: string; street?: string; propertyType?: string; projectKind?: string };
  files?: GuestFile[];
  /** Schritte mit KI-Vorschlägen, die der Nutzer noch nicht bestätigt hat. */
  aiPending?: string[];
  /** Bei mehreren Leistungen: je Leistung eigene Angebote („single“) oder alles als Paket an einen Anbieter („package“). */
  award?: "single" | "package";
  /** Direktanfrage aus einem Betriebsprofil: nur dieser Betrieb wird eingeladen. Wird nur serverseitig gesetzt. */
  direct?: { orgId: string; name: string };
};

const expires = () => new Date(Date.now() + GUEST_TTL_DAYS * 86400_000);

export async function createGuestDraft(source: string, initial: GuestData = {}) {
  const token = randomToken();
  const [g] = await db.insert(schema.guestDrafts).values({ tokenHash: sha256(token), data: initial, source, expiresAt: expires() }).returning();
  return { token, draft: g };
}

/** Offener, nicht abgelaufener Gastentwurf zum Token oder null. */
export async function findGuestDraft(token: string | undefined | null) {
  if (!token || token.length < 20 || token.length > 64) return null;
  const g = await db.query.guestDrafts.findFirst({ where: and(eq(schema.guestDrafts.tokenHash, sha256(token)), gt(schema.guestDrafts.expiresAt, new Date())) });
  return g ?? null;
}

async function requireOpen(token: string | undefined | null) {
  const g = await findGuestDraft(token);
  if (!g) throw notFound("Ihr Entwurf ist abgelaufen. Bitte beginnen Sie neu.");
  if (g.status !== "open") throw invalid("Dieser Auftrag wurde bereits übernommen.");
  return g;
}

const ALLOWED_KEYS: (keyof GuestData)[] = ["tradeIds", "answers", "sources", "aiPrompt", "job", "timing", "place", "aiPending", "award"];

/** Autosave. Übernimmt nur bekannte Abschnitte; Antworten werden auf die gewählten Gewerke beschränkt. */
export async function saveGuestDraft(token: string, patch: Partial<GuestData>, step?: string) {
  const g = await requireOpen(token);
  const clean: Partial<GuestData> = {};
  for (const k of ALLOWED_KEYS) if (k in patch) (clean as Record<string, unknown>)[k] = patch[k];
  if (clean.tradeIds) {
    if (!Array.isArray(clean.tradeIds) || clean.tradeIds.length > GUEST_MAX_TRADES) throw invalid(`Bitte höchstens ${GUEST_MAX_TRADES} Leistungen auswählen.`);
    const valid = await db.select({ id: schema.trades.id }).from(schema.trades).where(and(inArray(schema.trades.id, clean.tradeIds.length ? clean.tradeIds : ["00000000-0000-0000-0000-000000000000"]), eq(schema.trades.active, true)));
    clean.tradeIds = clean.tradeIds.filter((id) => valid.some((v) => v.id === id));
  }
  if (clean.job) clean.job = { title: clean.job.title?.slice(0, 140), description: clean.job.description?.slice(0, 5000) };
  if (clean.award && clean.award !== "single" && clean.award !== "package") delete clean.award;
  if (clean.aiPrompt) clean.aiPrompt = clean.aiPrompt.slice(0, 4000);
  if (clean.aiPending) clean.aiPending = clean.aiPending.filter((x) => (GUEST_STEPS as readonly string[]).includes(x));
  if (clean.place?.postalCode && !/^\d{0,5}$/.test(clean.place.postalCode)) throw invalid("Bitte eine fünfstellige Postleitzahl angeben.");
  const data = { ...(g.data as GuestData), ...clean };
  if (JSON.stringify(data).length > 200_000) throw invalid("Der Entwurf ist zu groß.");
  const nextStep = step && (GUEST_STEPS as readonly string[]).includes(step) ? step : g.step;
  await db.update(schema.guestDrafts).set({ data, step: nextStep, updatedAt: new Date(), expiresAt: expires() }).where(eq(schema.guestDrafts.id, g.id));
  return data;
}

/** Direktanfrage an einen Betrieb setzen (nur über den Einstiegslink aus dem Betriebsprofil, nie aus Formulardaten). */
export async function setGuestDirect(token: string, slug: string) {
  const g = await requireOpen(token);
  const o = await db.query.organizations.findFirst({ where: eq(schema.organizations.slug, slug) });
  if (!o || (o.kind !== "contractor" && o.kind !== "both")) return null;
  const data: GuestData = { ...(g.data as GuestData), direct: { orgId: o.id, name: o.name } };
  await db.update(schema.guestDrafts).set({ data, updatedAt: new Date() }).where(eq(schema.guestDrafts.id, g.id));
  return data.direct;
}

export async function restartGuestDraft(token: string) {
  const g = await requireOpen(token);
  for (const f of (g.data as GuestData).files ?? []) await rm(fullPath(f.key), { force: true });
  await db.update(schema.guestDrafts).set({ data: {}, step: "leistung", updatedAt: new Date() }).where(eq(schema.guestDrafts.id, g.id));
}

// ------------------------------------------------------------------ Fotos/Pläne vor der Registrierung
export async function storeGuestFile(token: string, file: File) {
  const g = await requireOpen(token);
  const data = g.data as GuestData;
  const files = data.files ?? [];
  if (files.length >= GUEST_MAX_FILES) throw invalid(`Vor der Registrierung sind höchstens ${GUEST_MAX_FILES} Dateien möglich. Weitere Unterlagen können Sie danach ergänzen.`);
  if (!file || file.size === 0) throw invalid("Bitte eine Datei auswählen.");
  if (file.size > GUEST_MAX_FILE_BYTES) throw invalid("Die Datei ist größer als 10 MB.");
  const buf = Buffer.from(await file.arrayBuffer());
  const mime = detectType(file.name, buf); // prüft Magic Bytes, wirft bei unbekanntem/gefälschtem Typ
  if (!GUEST_MIME.includes(mime)) throw invalid("Vor der Registrierung sind nur Fotos (JPG, PNG, WEBP) und PDF möglich.");
  const key = `${g.id}/${randomToken().replace(/[^A-Za-z0-9_-]/g, "")}`;
  await mkdir(fullPath(g.id), { recursive: true });
  await writeFile(fullPath(key), buf);
  const entry: GuestFile = { key, name: safeName(file.name), mime, size: buf.length, sha256: sha256(buf) };
  await db.update(schema.guestDrafts).set({ data: { ...data, files: [...files, entry] }, updatedAt: new Date() }).where(eq(schema.guestDrafts.id, g.id));
  return entry;
}

export async function removeGuestFile(token: string, key: string) {
  const g = await requireOpen(token);
  const data = g.data as GuestData;
  const f = (data.files ?? []).find((x) => x.key === key);
  if (!f) throw notFound("Datei nicht gefunden.");
  await rm(fullPath(f.key), { force: true });
  await db.update(schema.guestDrafts).set({ data: { ...data, files: (data.files ?? []).filter((x) => x.key !== key) }, updatedAt: new Date() }).where(eq(schema.guestDrafts.id, g.id));
}

// ------------------------------------------------------------------ Prüfung je Schritt
/** Kontaktdaten gehören nicht in die öffentliche Beschreibung (Schutz vor Umgehung und Spam). */
export function containsContactData(text: string) {
  if (/[\w.+-]+@[\w-]+\.[\w.-]+/.test(text)) return true;
  const digits = text.replace(/[\s/()+.-]/g, " ").match(/\d[\d ]{8,}\d/g) ?? [];
  return digits.some((d) => d.replace(/ /g, "").length >= 9 && /^(0|49)/.test(d.replace(/ /g, "")));
}

export type GuestIssue = { step: GuestStep; message: string };
const STEP_LABELS: Record<GuestStep, string> = { leistung: "Leistung", fragen: "Details", beschreibung: "Beschreibung", termin: "Termin", ort: "Ort", konto: "Abschicken" };

/**
 * Übernimmt einen KI-Entwurf in den Gastentwurf. Vorhandene Eingaben des Nutzers werden nie überschrieben.
 * Alle übernommenen Werte sind als KI-Vorschlag markiert und müssen bestätigt werden.
 */
export async function applyAiDraft(token: string, s: { tradeIds: string[]; answers: Record<string, Answers>; title?: string; description?: string; timing?: string; postalCode?: string; city?: string; propertyType?: string; projectKind?: string }, prompt: string) {
  const g = await requireOpen(token);
  const d = g.data as GuestData;
  const tradeIds = Array.from(new Set([...(d.tradeIds ?? []), ...s.tradeIds])).slice(0, GUEST_MAX_TRADES);
  const answers = { ...(d.answers ?? {}) };
  const sources = { ...(d.sources ?? {}) };
  let filled = 0;
  for (const [tid, a] of Object.entries(s.answers)) {
    if (!tradeIds.includes(tid)) continue;
    const cur = { ...(answers[tid] ?? {}) }, src = { ...(sources[tid] ?? {}) };
    for (const [k, v] of Object.entries(a)) if (cur[k] === undefined) { cur[k] = v; src[k] = "ai_suggested"; filled++; }
    answers[tid] = cur; sources[tid] = src;
  }
  const pending = new Set(d.aiPending ?? []);
  const job = { ...(d.job ?? {}) };
  if (!job.description && s.description) { job.description = s.description; job.title = job.title || s.title; pending.add("beschreibung"); }
  const timing = { ...(d.timing ?? {}) };
  if (!timing.when && s.timing && s.timing !== "date") { timing.when = s.timing; pending.add("termin"); }
  const place = { ...(d.place ?? {}) };
  const before = JSON.stringify(place);
  if (!place.postalCode && s.postalCode) place.postalCode = s.postalCode;
  if (!place.city && s.city) place.city = s.city;
  if (!place.propertyType && s.propertyType) place.propertyType = s.propertyType;
  if (!place.projectKind && s.projectKind) place.projectKind = s.projectKind;
  if (JSON.stringify(place) !== before) pending.add("ort");
  if (filled) pending.add("fragen");
  const data: GuestData = { ...d, tradeIds, answers, sources, job, timing, place, aiPrompt: prompt.slice(0, 4000), aiPending: [...pending] };
  await db.update(schema.guestDrafts).set({ data, step: tradeIds.length ? "fragen" : "leistung", updatedAt: new Date(), expiresAt: expires() }).where(eq(schema.guestDrafts.id, g.id));
  return { tradeIds, filled, pending: [...pending] };
}

export async function guestIssues(data: GuestData): Promise<GuestIssue[]> {
  const issues: GuestIssue[] = [];
  if (!data.tradeIds?.length) issues.push({ step: "leistung", message: "Bitte wählen Sie mindestens eine Leistung." });
  const aiOpen = Object.values(data.sources ?? {}).reduce((n, m) => n + Object.values(m).filter((v) => v === "ai_suggested").length, 0);
  if (aiOpen) issues.push({ step: "fragen", message: `Bitte prüfen und bestätigen Sie ${aiOpen === 1 ? "den KI-Vorschlag" : `die ${aiOpen} KI-Vorschläge`} bei den Details.` });
  for (const st of data.aiPending ?? []) if (st !== "fragen") issues.push({ step: st as GuestStep, message: `Bitte prüfen Sie die von der KI vorgeschlagenen Angaben im Schritt „${STEP_LABELS[st as GuestStep] ?? st}“.` });
  for (const tid of data.tradeIds ?? []) {
    const qn = await loadQuestionnaire(tid);
    const v = validateAnswers(qn.questions, pruneAnswers(qn.questions, data.answers?.[tid] ?? {}));
    for (const i of v) issues.push({ step: "fragen", message: `„${qn.questions.find((q) => q.key === i.key)?.label ?? i.key}“: ${i.message}` });
  }
  if (!data.job?.description || data.job.description.trim().length < 20) issues.push({ step: "beschreibung", message: "Bitte beschreiben Sie den Auftrag in mindestens 20 Zeichen." });
  else if (containsContactData(`${data.job.title ?? ""} ${data.job.description}`)) issues.push({ step: "beschreibung", message: "Bitte keine E-Mail-Adressen oder Telefonnummern in die Beschreibung schreiben. Kontaktdaten erhalten nur Betriebe, die Sie auswählen." });
  if (!data.timing?.when) issues.push({ step: "termin", message: "Bitte wählen Sie, wann der Auftrag ausgeführt werden soll." });
  if (data.timing?.when === "date" && !data.timing.startDate) issues.push({ step: "termin", message: "Bitte ein Startdatum angeben." });
  if (!data.place?.postalCode || !/^\d{5}$/.test(data.place.postalCode)) issues.push({ step: "ort", message: "Bitte eine fünfstellige Postleitzahl angeben." });
  else if (!centroidForPostalCode(data.place.postalCode)) issues.push({ step: "ort", message: "Diese Postleitzahl ist uns nicht bekannt." });
  if (!data.place?.city?.trim()) issues.push({ step: "ort", message: "Bitte den Ort angeben." });
  return issues;
}

// ------------------------------------------------------------------ Übernahme nach Registrierung/Anmeldung
const iso = (d: Date) => d.toISOString().slice(0, 10);
function executionWindow(t: GuestData["timing"]): { start?: string; end?: string } {
  const now = Date.now(), day = 86400_000;
  switch (t?.when) {
    case "asap": return { start: iso(new Date(now + 14 * day)) };
    case "1-3m": return { start: iso(new Date(now + 30 * day)) };
    case "3m+": return { start: iso(new Date(now + 90 * day)) };
    case "date": return { start: t.startDate, end: t.endDate || undefined };
    default: return {};
  }
}

/** Abbildung Gastentwurf → Entwurf der Organisation (auch für Entwürfe aus externen KI-Assistenten). */
export async function guestToDraftData(gd: GuestData, opts: { termsConfirmed: boolean }): Promise<DraftData> {
  const trades = await db.select().from(schema.trades).where(inArray(schema.trades.id, gd.tradeIds ?? []));
  const win = executionWindow(gd.timing);
  const title = gd.job?.title?.trim() || `${trades.map((t) => t.name).join(", ")}${gd.place?.city ? ` in ${gd.place.city}` : ""}`;
  const answers: Record<string, Answers> = {};
  for (const tid of gd.tradeIds ?? []) { const qn = await loadQuestionnaire(tid); answers[tid] = pruneAnswers(qn.questions, gd.answers?.[tid] ?? {}); }
  return {
    projectKind: gd.place?.projectKind || (trades.length > 1 ? "sanierung" : "einzelgewerk"),
    propertyType: gd.place?.propertyType || "sonstige",
    projectMode: "new", scope: trades.length > 1 ? (gd.award === "package" ? "gc" : "multi") : "single",
    tradeIds: gd.tradeIds, answers, sources: gd.sources, aiPrompt: gd.aiPrompt,
    project: {
      name: title.slice(0, 140), description: gd.job?.description, postalCode: gd.place?.postalCode, city: gd.place?.city?.trim(), street: gd.place?.street?.trim() || null,
      bidDeadline: iso(new Date(Date.now() + 14 * 86400_000)), executionStart: win.start, executionEnd: win.end,
    },
    visibility: { showExactAddress: false, showClientName: false, showBudget: false },
    // Standardbedingungen; bei Gästen im letzten Schritt angezeigt und bestätigt
    terms: { contractType: "unit_price", materialIncluded: true, contractBasis: "BGB-Werkvertrag; bei Gewerbekunden VOB/B auf Wunsch", paymentTermsDays: 14, progressPayments: false, confirmed: opts.termsConfirmed },
    publication: gd.direct ? { mode: "invited", inviteRecommended: false, directOrgIds: [gd.direct.orgId] } : { mode: "public", inviteRecommended: true },
  };
}

// ------------------------------------------------------------------ Übergabe-Link (z. B. aus Claude/ChatGPT)
export const HANDOFF_TTL_DAYS = 7;
/** Erzeugt einen einmal nutzbaren Link, mit dem der Entwurf im Browser fortgesetzt wird. */
export async function createHandoff(guestId: string) {
  const code = randomToken().replace(/[^A-Za-z0-9_-]/g, "");
  await db.update(schema.guestDrafts).set({ handoffHash: sha256(code), handoffExpiresAt: new Date(Date.now() + HANDOFF_TTL_DAYS * 86400_000) }).where(eq(schema.guestDrafts.id, guestId));
  return code;
}
/** Löst den Link ein: neues Browser-Token, Link danach ungültig. */
export async function redeemHandoff(code: string) {
  if (!code || code.length < 20 || code.length > 64) return null;
  const g = await db.query.guestDrafts.findFirst({ where: and(eq(schema.guestDrafts.handoffHash, sha256(code)), gt(schema.guestDrafts.handoffExpiresAt, new Date()), eq(schema.guestDrafts.status, "open")) });
  if (!g) return null;
  const token = randomToken();
  const r = await db.update(schema.guestDrafts).set({ tokenHash: sha256(token), handoffHash: null, handoffExpiresAt: null, expiresAt: expires(), updatedAt: new Date() })
    .where(and(eq(schema.guestDrafts.id, g.id), eq(schema.guestDrafts.handoffHash, sha256(code)))).returning({ id: schema.guestDrafts.id });
  return r.length ? token : null;
}

export type ClaimResult = { draftId: string; tenderIds: string[]; published: boolean; blocking: string[] };

/**
 * Überführt den Gastentwurf in einen Entwurf der Organisation des Actors, übernimmt Dateien, erzeugt das LV
 * und veröffentlicht, wenn alles vollständig ist und der Gast „Auftrag einstellen“ bestätigt hat.
 */
export async function claimGuestDraft(actor: Actor, token: string, opts: { publish: boolean }): Promise<ClaimResult> {
  assertCan(actor, "tender.manage");
  const g = await requireOpen(token);
  const gd = g.data as GuestData;
  const issues = await guestIssues(gd);
  if (issues.length) throw invalid(issues[0].message);
  const data = await guestToDraftData(gd, { termsConfirmed: opts.publish });

  const draftId = await db.transaction(async (tx) => {
    const [d] = await tx.insert(schema.tenderDrafts).values({ organizationId: actor.orgId, createdById: actor.userId, mode: "guided", step: "review", title: data.project!.name, data }).returning();
    for (const f of gd.files ?? []) {
      const [doc] = await tx.insert(schema.documents).values({ organizationId: actor.orgId, draftId: d.id, category: f.mime === "application/pdf" ? "grundriss" : "foto", name: f.name, sharedWithBidders: true }).returning();
      await tx.insert(schema.documentVersions).values({ documentId: doc.id, version: 1, storageKey: f.key, mimeType: f.mime, sizeBytes: f.size, sha256: f.sha256, uploadedById: actor.userId });
    }
    await tx.update(schema.guestDrafts).set({ status: "claimed", claimedDraftId: d.id, claimedByUserId: actor.userId, updatedAt: new Date() }).where(and(eq(schema.guestDrafts.id, g.id), eq(schema.guestDrafts.status, "open")));
    await audit(tx, { orgId: actor.orgId, userId: actor.userId, action: "guest_draft.claimed", entity: "tender_draft", entityId: d.id, data: { source: g.source } });
    return d.id;
  });

  await generateDraftBoq(actor, draftId, { replace: true });
  if (!opts.publish) return { draftId, tenderIds: [], published: false, blocking: [] };
  const comp = await draftCompleteness(actor, draftId);
  if (comp.blocking.length) return { draftId, tenderIds: [], published: false, blocking: comp.blocking.map((b) => b.label) };
  const tenderIds = await publishDraft(actor, draftId);
  return { draftId, tenderIds, published: true, blocking: [] };
}

/** Aufräumen abgelaufener, nicht übernommener Gastentwürfe inkl. Dateien (z. B. per Cron). */
export async function purgeExpiredGuestDrafts() {
  const old = await db.select().from(schema.guestDrafts).where(and(lt(schema.guestDrafts.expiresAt, new Date()), eq(schema.guestDrafts.status, "open")));
  for (const g of old) {
    for (const f of (g.data as GuestData).files ?? []) await rm(fullPath(f.key), { force: true });
    await db.delete(schema.guestDrafts).where(eq(schema.guestDrafts.id, g.id));
  }
  return old.length;
}
