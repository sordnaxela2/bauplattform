"use server";
/**
 * Öffentliche Auftragsstrecke („erst Auftrag beschreiben, dann registrieren“).
 * Alle Angaben bleiben bis zum Absenden im Browser. Erst `submitQuickOrderAction` legt Konto bzw. Sitzung an,
 * erzeugt daraus einen regulären Entwurf (tender_drafts), lädt Fotos/Pläne hoch, erstellt das LV und
 * veröffentlicht – sofern vollständig. Sonst geht es im normalen Wizard beim Schritt „Prüfen“ weiter.
 */
import bcrypt from "bcryptjs";
import { z } from "zod";
import { headers } from "next/headers";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { createSession, getSession } from "@/lib/session";
import { slugify } from "@/lib/utils";
import { centroidForPostalCode } from "@/db/catalog";
import { audit } from "@/lib/audit";
import { rateLimit, isLimited, clearLimit } from "@/lib/rateLimit";
import { can } from "@/lib/permissions";
import type { Actor } from "@/lib/actor";
import { AppError } from "@/lib/errors";
import { loadQuestionnaire } from "@/modules/questionnaire/repo";
import { pruneAnswers, validateAnswers, generateBoqItems, type Question } from "@/modules/questionnaire/engine";
import { scoreContractor } from "@/modules/matching/score";
import { suggestTradesAnonymous, prefillAnswers, aiConfigured } from "@/modules/ai/provider";
import { createDraft, saveDraft, generateDraftBoq, draftCompleteness, publishDraft, type DraftData } from "@/modules/tenders/service";
import { storeUpload } from "@/modules/documents/service";

async function clientKey() {
  const h = await headers();
  return (h.get("x-forwarded-for") ?? h.get("x-real-ip") ?? "local").split(",")[0].trim();
}

/** Fragenkatalog eines Gewerks für die öffentliche Strecke (Kataloge sind keine vertraulichen Daten). */
export async function publicQuestionnaireAction(tradeId: string): Promise<{ ok: true; data: { questions: Question[]; generic: boolean } } | { ok: false; error: string }> {
  if (!rateLimit(`qo-q:${await clientKey()}`, 120, 60_000)) return { ok: false, error: "Zu viele Anfragen. Bitte kurz warten." };
  const t = await db.query.trades.findFirst({ where: and(eq(schema.trades.id, tradeId), eq(schema.trades.active, true)) });
  if (!t) return { ok: false, error: "Leistung nicht gefunden." };
  const q = await loadQuestionnaire(t.id);
  return { ok: true, data: { questions: q.questions, generic: q.generic } };
}

/** Freitext → Leistungsvorschlag. Mit hinterlegtem KI-Schlüssel per KI, sonst regelbasiert (gekennzeichnet). */
export async function publicSuggestTradesAction(text: string) {
  const ip = await clientKey();
  if (!rateLimit(`qo-s:${ip}`, 10, 60_000) || !rateLimit(`qo-s-day:${ip}`, 60, 24 * 3600_000)) return { ok: false as const, error: "Zu viele Anfragen. Bitte kurz warten." };
  if (text.trim().length < 5) return { ok: false as const, error: "Bitte beschreiben Sie Ihr Vorhaben in ein paar Worten." };
  const trades = (await db.select({ id: schema.trades.id, key: schema.trades.key, name: schema.trades.name, keywords: schema.trades.keywords })
    .from(schema.trades).where(eq(schema.trades.active, true)).orderBy(asc(schema.trades.sortOrder))).filter((t) => !t.key.startsWith("_"));
  const s = await suggestTradesAnonymous(text.slice(0, 4000), trades);
  return { ok: true as const, data: { provider: s.provider, trades: s.tradeKeys.map((k) => trades.find((t) => t.key === k)!).filter(Boolean).map((t) => ({ id: t.id, key: t.key, name: t.name, reason: s.reasons[t.key] })), projectKind: s.projectKind, hints: s.hints } };
}

/** Kennzeichnung für die Oberfläche: echte KI oder regelbasierter Testmodus. */
export async function publicAiInfoAction() { return { ai: aiConfigured() }; }

const PROPERTY_WORDS: [RegExp, string][] = [[/einfamilienhaus|\befh\b|reihenhaus|doppelhaush/, "einfamilienhaus"], [/mehrfamilienhaus|\bmfh\b/, "mehrfamilienhaus"], [/eigentumswohnung|\bwohnung\b|\betw\b/, "eigentumswohnung"], [/büro/, "buerogebaeude"], [/hotel/, "hotel"], [/laden|einzelhandel|geschäft/, "einzelhandel"], [/halle|lager|logistik/, "logistik"]];
const TIMING_WORDS: [RegExp, string][] = [[/dringend|sofort|notfall|asap|so schnell/, "dringend"], [/(in|innerhalb)( der nächsten)? (2|zwei) wochen/, "2wochen"], [/nächsten monat|innerhalb (eines|1) monats/, "1monat"], [/flexibel|keine eile/, "flexibel"]];

/**
 * Beschreibung → Vorbelegung der Fragen je gewählter Leistung (+ PLZ, Immobilie, Termin, Budget, falls genannt).
 * Alles kommt als Vorschlag zurück und wird in der Strecke Frage für Frage bestätigt.
 */
export async function publicPrefillAction(text: string, tradeIds: string[]) {
  const ip = await clientKey();
  if (!rateLimit(`qo-p:${ip}`, 10, 60_000) || !rateLimit(`qo-p-day:${ip}`, 60, 24 * 3600_000)) return { ok: false as const, error: "Zu viele Anfragen. Bitte kurz warten." };
  const input = String(text ?? "").slice(0, 4000);
  const ids = (Array.isArray(tradeIds) ? tradeIds : []).filter((t) => typeof t === "string" && /^[0-9a-f-]{36}$/.test(t)).slice(0, 6);
  const answers: Record<string, Record<string, unknown>> = {};
  const notes: string[] = [];
  let provider: "anthropic" | "mock" = "mock";
  for (const tid of ids) {
    const t = await db.query.trades.findFirst({ where: eq(schema.trades.id, tid) });
    if (!t) continue;
    const qn = await loadQuestionnaire(tid);
    const r = await prefillAnswers(input, t.name, qn.questions.map((q) => ({ key: q.key, label: q.label, type: q.type, unit: q.unit, minValue: q.minValue, maxValue: q.maxValue, options: q.options.map((o) => ({ value: o.value, label: o.label })) })));
    if (r.provider === "anthropic") provider = "anthropic";
    // Nicht vorab kürzen: Folgefragen werden sichtbar, sobald der Nutzer die Vorfrage beantwortet; beim Absenden wird gekürzt
    answers[tid] = r.answers;
    for (const n of r.notes) if (!notes.includes(n)) notes.push(n);
  }
  const low = input.toLowerCase();
  const plz = input.match(/\b(\d{5})\b/)?.[1] ?? null;
  const city = plz ? input.match(new RegExp(`${plz}\\s+([A-ZÄÖÜ][a-zäöüß]+(?:[ -][A-ZÄÖÜ][a-zäöüß]+)?)`))?.[1] ?? null : null;
  const budgetM = low.match(/(?:budget|maximal|max\.?|bis zu|ca\.?)\s*(\d{1,3}(?:[.\s]?\d{3})*|\d+)\s*(?:€|euro|eur)/);
  return { ok: true as const, data: {
    provider, answers, notes,
    postalCode: plz, city,
    propertyType: PROPERTY_WORDS.find(([r]) => r.test(low))?.[1] ?? null,
    timing: TIMING_WORDS.find(([r]) => r.test(low))?.[1] ?? null,
    budget: budgetM ? budgetM[1].replace(/\s/g, "") : null,
  } };
}

/**
 * Vorschau vor dem Konto-Schritt: echte, passende Betriebe aus dem Netzwerk (gleiches Scoring wie nach der
 * Veröffentlichung, ohne kundenspezifische Kriterien). Nur öffentliche Profilangaben.
 */
export async function publicMatchPreviewAction(input: { tradeIds: string[]; postalCode: string; startDate?: string | null }) {
  if (!rateLimit(`qo-m:${await clientKey()}`, 60, 60_000)) return { ok: false as const, error: "Zu viele Anfragen. Bitte kurz warten." };
  const tradeIds = Array.isArray(input.tradeIds) ? input.tradeIds.filter((t) => typeof t === "string" && /^[0-9a-f-]{36}$/.test(t)).slice(0, 10) : [];
  if (!tradeIds.length || !/^\d{5}$/.test(input.postalCode ?? "")) return { ok: true as const, data: { total: 0, list: [] } };
  const trades = await db.select().from(schema.trades).where(inArray(schema.trades.id, tradeIds));
  const c = centroidForPostalCode(input.postalCode);
  const orgs = await db.select().from(schema.organizations).where(inArray(schema.organizations.kind, ["contractor", "both"]));
  if (!orgs.length) return { ok: true as const, data: { total: 0, list: [] } };
  const ids = orgs.map((o) => o.id);
  const ot = await db.select().from(schema.organizationTrades).where(inArray(schema.organizationTrades.organizationId, ids));
  const certs = await db.select({ org: schema.certifications.organizationId }).from(schema.certifications).where(inArray(schema.certifications.organizationId, ids));
  const refs = await db.select({ org: schema.referenceProjects.organizationId }).from(schema.referenceProjects).where(inArray(schema.referenceProjects.organizationId, ids));
  const revs = await db.select({ org: schema.reviews.revieweeOrgId, rating: schema.reviews.rating }).from(schema.reviews).where(inArray(schema.reviews.revieweeOrgId, ids));
  const best = new Map<string, { score: number; distanceKm: number | null; trades: Set<string> }>();
  for (const t of trades) {
    for (const o of orgs) {
      const r = scoreContractor({
        id: o.id, name: o.name, tradeIds: ot.filter((x) => x.organizationId === o.id).map((x) => x.tradeId),
        lat: o.lat ? Number(o.lat) : null, lng: o.lng ? Number(o.lng) : null, serviceRadiusKm: o.serviceRadiusKm,
        minOrderCents: o.minOrderCents, maxOrderCents: o.maxOrderCents, availableFrom: o.availableFrom,
        verified: o.verification === "verified", certificationCount: certs.filter((x) => x.org === o.id).length,
        referenceCount: refs.filter((x) => x.org === o.id).length, previousContractsWithClient: 0,
      }, { tradeId: t.id, parentTradeId: t.parentId, lat: c ? c[0] : null, lng: c ? c[1] : null, volumeCents: null, startDate: input.startDate ?? null });
      if (!r.eligible) continue;
      const cur = best.get(o.id) ?? { score: 0, distanceKm: r.distanceKm, trades: new Set<string>() };
      cur.score = Math.max(cur.score, r.score); cur.trades.add(t.name);
      best.set(o.id, cur);
    }
  }
  const list = [...best.entries()].map(([id, b]) => {
    const o = orgs.find((x) => x.id === id)!;
    const rs = revs.filter((r) => r.org === id);
    return { id, slug: o.slug, name: o.name, city: o.city, verified: o.verification === "verified", isDemo: o.isDemo, score: b.score,
      distanceKm: b.distanceKm != null ? Math.round(b.distanceKm) : null, trades: [...b.trades],
      rating: rs.length ? Math.round((rs.reduce((a, r) => a + r.rating, 0) / rs.length) * 10) / 10 : null, reviewCount: rs.length };
  }).sort((a, b) => b.score - a.score);
  return { ok: true as const, data: { total: list.length, list: list.slice(0, 12) } };
}

/** Vorschau des Leistungsverzeichnisses aus den bisherigen Antworten (dieselben Regeln wie beim Anlegen). */
export async function publicBoqPreviewAction(input: { tradeIds: string[]; answers: Record<string, Record<string, unknown>> }) {
  if (!rateLimit(`qo-b:${await clientKey()}`, 60, 60_000)) return { ok: false as const, error: "Zu viele Anfragen. Bitte kurz warten." };
  const out: { trade: string; items: { shortText: string; quantity: string | null; unit: string; optional: boolean }[] }[] = [];
  for (const tid of (input.tradeIds ?? []).slice(0, 10)) {
    const t = await db.query.trades.findFirst({ where: eq(schema.trades.id, tid) });
    if (!t) continue;
    const qn = await loadQuestionnaire(tid);
    const a = pruneAnswers(qn.questions, input.answers?.[tid] ?? {});
    out.push({ trade: t.name, items: generateBoqItems(qn.rules, a, qn.questions).map((i) => ({ shortText: i.shortText, quantity: i.quantity, unit: i.unit, optional: i.isOptional })) });
  }
  return { ok: true as const, data: out };
}

// ------------------------------------------------------------------ Absenden
const OrderSchema = z.object({
  tradeIds: z.array(z.string().uuid()).min(1, "Bitte eine Leistung wählen.").max(10),
  answers: z.record(z.string(), z.record(z.string(), z.unknown())),
  sources: z.record(z.string(), z.record(z.string(), z.string())).default({}),
  projectKind: z.string().max(40),
  propertyType: z.string().max(40),
  postalCode: z.string().regex(/^\d{5}$/, "Bitte eine fünfstellige PLZ angeben."),
  city: z.string().min(2, "Bitte den Ort angeben.").max(80),
  street: z.string().max(120).optional().default(""),
  timing: z.string().max(20),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")).default(""),
  budget: z.string().max(20).optional().default(""),
  title: z.string().min(5, "Bitte einen Titel mit mindestens 5 Zeichen angeben.").max(140),
  description: z.string().max(5000).optional().default(""),
  bidDeadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Bitte eine Angebotsfrist wählen."),
  standardTerms: z.boolean(),
  publication: z.enum(["public", "invited"]),
  inviteRecommended: z.boolean(),
  directOrgSlug: z.string().max(120).optional().default(""),
  inviteOrgIds: z.array(z.string().uuid()).max(5, "Höchstens 5 Betriebe auswählen.").optional().default([]),
  customerType: z.enum(["privat", "gewerblich"]),
  clientType: z.string().max(40).optional().default(""),
});

const RegisterSchema = z.object({
  name: z.string().min(2, "Bitte Ihren Namen angeben."),
  email: z.string().email("Bitte eine gültige E-Mail-Adresse angeben."),
  password: z.string().min(10, "Mindestens 10 Zeichen."),
  company: z.string().optional().default(""),
  phone: z.string().max(40).optional().default(""),
  privacy: z.literal(true, { message: "Bitte der Datenschutzerklärung zustimmen." }),
});

export type QuickOrderResult =
  | { ok: true; redirectTo: string; published: boolean }
  | { ok: false; error?: string; fieldErrors?: Record<string, string> };

const CLIENT_TYPES = ["bautraeger", "projektentwickler", "bestandshalter", "generalunternehmer", "privat", "architekt", "sonstige"] as const;

const addDays = (d: number) => { const x = new Date(); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10); };
const TIMING_START: Record<string, number | null> = { dringend: 3, "2wochen": 14, "1monat": 30, "3monate": 75, flexibel: null, datum: null };

export async function submitQuickOrderAction(fd: FormData): Promise<QuickOrderResult> {
  try {
    const ip = await clientKey();
    if (!rateLimit(`qo-submit:${ip}`, 15, 60 * 60_000)) return { ok: false, error: "Zu viele Versuche. Bitte später erneut versuchen." };

    // 1) Auftragsdaten prüfen
    let raw: unknown;
    try { raw = JSON.parse(String(fd.get("order") ?? "")); } catch { return { ok: false, error: "Die Angaben konnten nicht gelesen werden. Bitte Seite neu laden." }; }
    const parsed = OrderSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Ungültige Angaben." };
    const o = parsed.data;
    if (new Date(`${o.bidDeadline}T18:00:00`) <= new Date()) return { ok: false, error: "Die Angebotsfrist muss in der Zukunft liegen." };

    const trades = await db.select().from(schema.trades).where(and(inArray(schema.trades.id, o.tradeIds), eq(schema.trades.active, true)));
    if (trades.length !== new Set(o.tradeIds).size) return { ok: false, error: "Unbekannte Leistung." };
    // Antworten nur für gewählte Gewerke und nur sichtbare, gültige Fragen übernehmen
    const answers: Record<string, Record<string, unknown>> = {};
    for (const tid of o.tradeIds) {
      const qn = await loadQuestionnaire(tid);
      const a = pruneAnswers(qn.questions, o.answers[tid] ?? {});
      const bad = validateAnswers(qn.questions, a).filter((i) => i.message !== "Pflichtangabe fehlt (oder „Noch nicht bekannt“ wählen).");
      if (bad.length) return { ok: false, error: `Bitte prüfen: „${qn.questions.find((q) => q.key === bad[0].key)?.label}“ – ${bad[0].message}` };
      answers[tid] = a;
    }
    const pickedOrgs = o.inviteOrgIds.length ? await db.select({ id: schema.organizations.id, kind: schema.organizations.kind }).from(schema.organizations).where(inArray(schema.organizations.id, o.inviteOrgIds)) : [];
    if (pickedOrgs.some((x) => x.kind !== "contractor" && x.kind !== "both") || pickedOrgs.length !== new Set(o.inviteOrgIds).size) return { ok: false, error: "Ein ausgewählter Betrieb wurde nicht gefunden." };
    if (o.publication === "invited" && !pickedOrgs.length && !o.inviteRecommended && !o.directOrgSlug) return { ok: false, error: "Bitte mindestens einen Betrieb auswählen oder „Alle passenden Betriebe“ wählen." };
    let directOrg: typeof schema.organizations.$inferSelect | undefined;
    if (o.directOrgSlug) {
      directOrg = await db.query.organizations.findFirst({ where: eq(schema.organizations.slug, o.directOrgSlug) });
      if (!directOrg || !["contractor", "both"].includes(directOrg.kind)) return { ok: false, error: "Der angefragte Betrieb wurde nicht gefunden." };
    }

    // 2) Konto: angemeldet bleiben, anmelden oder neu registrieren
    const mode = String(fd.get("accountMode") ?? "register");
    let userId: string, orgId: string;
    const session = await getSession();
    if (session && mode === "session") {
      userId = session.id; orgId = session.org.id;
    } else if (mode === "login") {
      const email = String(fd.get("email") ?? "").trim().toLowerCase();
      const password = String(fd.get("password") ?? "");
      if (isLimited(`login:${email}`, 10)) return { ok: false, error: "Zu viele Anmeldeversuche. Bitte in 10 Minuten erneut versuchen." };
      const user = await db.query.users.findFirst({ where: eq(schema.users.email, email) });
      if (!user?.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
        rateLimit(`login:${email}`, 10, 10 * 60_000);
        return { ok: false, fieldErrors: { password: "E-Mail oder Passwort ist falsch." } };
      }
      clearLimit(`login:${email}`);
      const m = await db.query.organizationMembers.findFirst({ where: eq(schema.organizationMembers.userId, user.id) });
      if (!m) return { ok: false, error: "Ihr Zugang ist keinem Unternehmen zugeordnet." };
      userId = user.id; orgId = m.organizationId;
      await createSession(userId, orgId);
      await audit(db, { orgId, userId, action: "auth.login", entity: "user", entityId: userId });
    } else {
      const r = RegisterSchema.safeParse({
        name: fd.get("name"), email: fd.get("email"), password: fd.get("password"), company: fd.get("company") ?? "", phone: fd.get("phone") ?? "", privacy: fd.get("privacy") === "on",
      });
      if (!r.success) return { ok: false, fieldErrors: Object.fromEntries(r.error.issues.map((i) => [String(i.path[0]), i.message])) };
      const d = r.data;
      if (o.customerType === "gewerblich" && d.company.trim().length < 2) return { ok: false, fieldErrors: { company: "Bitte den Firmennamen angeben." } };
      const email = d.email.toLowerCase();
      if (!rateLimit(`register:${email}`, 5, 60 * 60_000)) return { ok: false, error: "Zu viele Versuche." };
      if (await db.query.users.findFirst({ where: eq(schema.users.email, email) })) return { ok: false, fieldErrors: { email: "Für diese E-Mail besteht bereits ein Zugang. Bitte „Ich habe schon einen Zugang“ wählen." } };
      const orgName = o.customerType === "privat" ? `${d.name} (privat)` : d.company.trim();
      const ct = o.customerType === "privat" ? "privat" : (CLIENT_TYPES as readonly string[]).includes(o.clientType) ? o.clientType : "sonstige";
      const c = centroidForPostalCode(o.postalCode);
      const ids = await db.transaction(async (tx) => {
        const [u] = await tx.insert(schema.users).values({ email, name: d.name, passwordHash: await bcrypt.hash(d.password, 12) }).returning();
        let slug = slugify(orgName) || "auftraggeber";
        if (await tx.query.organizations.findFirst({ where: eq(schema.organizations.slug, slug) })) slug = `${slug}-${u.id.slice(0, 6)}`;
        const [org] = await tx.insert(schema.organizations).values({ name: orgName, slug, kind: "client", clientType: ct as (typeof CLIENT_TYPES)[number], postalCode: o.postalCode, city: o.city, lat: c ? String(c[0]) : null, lng: c ? String(c[1]) : null }).returning();
        await tx.insert(schema.organizationMembers).values({ organizationId: org.id, userId: u.id, role: "owner" });
        await tx.insert(schema.subscriptions).values({ organizationId: org.id, plan: "free" });
        await audit(tx, { orgId: org.id, userId: u.id, action: "auth.registered", entity: "organization", entityId: org.id, data: { via: "auftrag-erstellen" } });
        return { userId: u.id, orgId: org.id };
      });
      userId = ids.userId; orgId = ids.orgId;
      await createSession(userId, orgId);
    }

    const m = await db.query.organizationMembers.findFirst({ where: and(eq(schema.organizationMembers.userId, userId), eq(schema.organizationMembers.organizationId, orgId)) });
    if (!m) return { ok: false, error: "Ihr Zugang ist keinem Unternehmen zugeordnet." };
    const actor: Actor = { userId, orgId, role: m.role };
    if (!can(actor.role, "tender.manage")) return { ok: false, error: "Sie sind angemeldet, aber Ihre Rolle darf keine Aufträge erstellen. Bitte wenden Sie sich an den Inhaber Ihres Unternehmenszugangs." };
    if (directOrg && directOrg.id === orgId) return { ok: false, error: "Sie können keine Anfrage an Ihr eigenes Unternehmen stellen." };

    // 3) Entwurf anlegen – dieselbe Datenstruktur wie im Wizard
    const offset = TIMING_START[o.timing];
    const executionStart = o.timing === "datum" ? o.startDate || undefined : offset != null ? addDays(offset) : undefined;
    const materialAnswer = Object.values(answers).map((a) => a.material_by).find((v) => v === "client" || v === "contractor");
    const timingText: Record<string, string> = { dringend: "so schnell wie möglich", "2wochen": "innerhalb von 2 Wochen", "1monat": "innerhalb eines Monats", "3monate": "in 1–3 Monaten", flexibel: "flexibel / nach Absprache", datum: o.startDate ? `ab ${o.startDate.split("-").reverse().join(".")}` : "zu einem Wunschtermin" };
    const description = [o.description.trim(), `Gewünschter Beginn: ${timingText[o.timing] ?? "nach Absprache"}.`].filter(Boolean).join("\n\n");
    const patch: Partial<DraftData> = {
      projectKind: o.projectKind, propertyType: o.propertyType, projectMode: "new",
      scope: o.tradeIds.length > 1 ? "multi" : "single", tradeIds: o.tradeIds, answers,
      sources: Object.fromEntries(o.tradeIds.map((t) => [t, Object.fromEntries(Object.entries(o.sources[t] ?? {}).filter(([k, v]) => k in answers[t] && ["confirmed", "estimated", "unknown", "ai_suggested"].includes(v)))])),
      project: {
        name: o.title.trim(), street: o.street.trim() || undefined, postalCode: o.postalCode, city: o.city.trim(), description,
        bidDeadline: `${o.bidDeadline}T18:00:00`, executionStart, estimatedVolume: o.budget.trim() || undefined,
        siteVisit: "nach Vereinbarung",
      },
      visibility: { showExactAddress: false, showClientName: o.customerType !== "privat", showBudget: false },
      publication: {
        mode: directOrg ? "invited" : o.publication,
        inviteRecommended: !directOrg && !pickedOrgs.length && o.inviteRecommended,
        directOrgIds: directOrg ? [directOrg.id] : pickedOrgs.map((x) => x.id).filter((id) => id !== orgId),
      },
      ...(o.standardTerms ? { terms: {
        contractType: "unit_price" as const, materialIncluded: materialAnswer !== "client",
        contractBasis: o.customerType === "privat" ? "BGB-Werkvertrag" : "VOB/B", paymentTermsDays: 30, progressPayments: o.customerType !== "privat",
        warrantyMonths: o.customerType === "privat" ? 60 : 48, retentionPct: o.customerType === "privat" ? undefined : "5", confirmed: true,
      } } : {}),
    };
    const draft = await createDraft(actor, "guided");
    await saveDraft(actor, draft.id, patch, "review");
    await audit(db, { orgId, userId, action: "draft.created_from_public_flow", entity: "tender_draft", entityId: draft.id });

    // 4) Fotos/Pläne (bis zu 10 Dateien)
    const files = fd.getAll("file").filter((f): f is File => f instanceof File && f.size > 0).slice(0, 10);
    const uploadErrors: string[] = [];
    for (const f of files) {
      try { await storeUpload(actor, f, { draftId: draft.id, category: /\.(jpe?g|png|heic|webp)$/i.test(f.name) ? "foto" : "grundriss", sharedWithBidders: true }); }
      catch (e) { uploadErrors.push(`${f.name}: ${e instanceof AppError ? e.message : "Upload fehlgeschlagen"}`); }
    }

    // 5) LV aus den Antworten erzeugen und – wenn vollständig – veröffentlichen
    await generateDraftBoq(actor, draft.id, { replace: false });
    const comp = await draftCompleteness(actor, draft.id);
    if (!comp.blocking.length && !uploadErrors.length) {
      const [tenderId] = await publishDraft(actor, draft.id);
      return { ok: true, published: true, redirectTo: tenderId ? `/app/ausschreibungen/${tenderId}?neu=1` : "/app" };
    }
    return { ok: true, published: false, redirectTo: `/app/neu/${draft.id}?schritt=review&aus=schnellstart` };
  } catch (e) {
    if (e instanceof AppError) return { ok: false, error: e.message };
    console.error(e);
    return { ok: false, error: "Ein unerwarteter Fehler ist aufgetreten. Bitte erneut versuchen." };
  }
}
