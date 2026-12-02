import "server-only";
import { z } from "zod";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { can } from "@/lib/permissions";
import { audit } from "@/lib/audit";
import { AppError, invalid } from "@/lib/errors";
import { rateLimit } from "@/lib/rateLimit";
import { formatEUR } from "@/lib/money";
import { loadQuestionnaire } from "@/modules/questionnaire/repo";
import { sanitizeAiAnswers } from "@/modules/questionnaire/sanitize";
import { validateAnswers, pruneAnswers, type Answers, type Question } from "@/modules/questionnaire/engine";
import { stripContactData } from "@/modules/ai/extract";
import { createGuestDraft, createHandoff, guestToDraftData, HANDOFF_TTL_DAYS, TIMINGS, type GuestData } from "@/modules/guest/service";
import type { Actor } from "@/lib/actor";

/**
 * MCP-Server (Model Context Protocol, Streamable HTTP, zustandslos) für Claude, ChatGPT und andere Assistenten.
 *
 * Ohne Anmeldung: Leistungen suchen, Fragenkatalog lesen, Auftragsentwurf anlegen → Rückgabe eines Einmal-Links.
 *   Der Nutzer öffnet den Link, prüft alle Angaben (als KI-Vorschlag markiert) und schickt erst dann selbst ab.
 * Mit persönlichem Schlüssel (Bearer): zusätzlich eigene Ausschreibungen und Angebote lesen, Entwurf im Konto anlegen.
 *
 * Grundsätze: Assistenten können nichts veröffentlichen, vergeben, freigeben oder bezahlen. Alle Eingaben sind
 * nicht vertrauenswürdig und werden gegen den Katalog validiert. Kontaktdaten werden aus Beschreibungen entfernt.
 */

export const MCP_PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
export const SERVER_INFO = { name: "bauplattform", title: "Bauplattform", version: "1.0.0" };
const INSTRUCTIONS = [
  "Bauplattform ist ein Marktplatz für Bau- und Handwerksaufträge in Deutschland.",
  "Ablauf für einen neuen Auftrag: 1) search_services mit Stichworten aufrufen, 2) get_questionnaire für die passende Leistung abrufen,",
  "3) nur Antworten übernehmen, die der Nutzer genannt hat (nichts erfinden, keine Maße schätzen), fehlende Pflichtangaben beim Nutzer erfragen,",
  "4) create_job_draft aufrufen und dem Nutzer den zurückgegebenen Link geben. Der Nutzer prüft und schickt den Auftrag selbst ab.",
  "Keine Namen, E-Mail-Adressen oder Telefonnummern in Titel oder Beschreibung übernehmen. Keine Preise schätzen.",
].join(" ");

export type McpContext = { actor: (Actor & { userName: string; orgName: string }) | null; baseUrl: string; ip: string };
type ToolResult = { content: { type: "text"; text: string }[]; structuredContent?: Record<string, unknown>; isError?: boolean };
type Tool = {
  name: string; title: string; description: string; inputSchema: Record<string, unknown>;
  annotations: { readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint?: boolean };
  auth: boolean;
  run: (args: unknown, ctx: McpContext) => Promise<ToolResult>;
};

const ok = (text: string, structured?: Record<string, unknown>): ToolResult => ({ content: [{ type: "text", text }], ...(structured ? { structuredContent: structured } : {}) });
const fail = (text: string): ToolResult => ({ content: [{ type: "text", text }], isError: true });

async function activeTrades() {
  const rows = await db.select({ id: schema.trades.id, key: schema.trades.key, name: schema.trades.name, keywords: schema.trades.keywords, categoryId: schema.trades.categoryId, hasQuestionnaire: schema.trades.hasQuestionnaire })
    .from(schema.trades).where(eq(schema.trades.active, true)).orderBy(asc(schema.trades.sortOrder));
  return rows.filter((t) => !t.key.startsWith("_"));
}

function describeQuestion(q: Question) {
  return {
    key: q.key, label: q.label, type: q.type, required: q.required, unit: q.unit ?? undefined, help: q.help ?? undefined,
    min: q.minValue ?? undefined, max: q.maxValue ?? undefined, allow_unknown: q.allowUnknown,
    options: q.options.length ? q.options.map((o) => ({ value: o.value, label: o.label })) : undefined,
    shown_only_if: q.visibleIf.length ? q.visibleIf.map((g) => g.map((c) => `${c.key} ${c.op} ${JSON.stringify(c.value)}`).join(" AND ")).join(" OR ") : undefined,
  };
}

// ------------------------------------------------------------------ Werkzeuge
const SearchArgs = z.object({ query: z.string().trim().max(200).optional().default(""), limit: z.number().int().min(1).max(50).optional().default(10) });
const QnArgs = z.object({ service_key: z.string().trim().max(60) });
const DraftArgs = z.object({
  services: z.array(z.string().trim().max(60)).min(1).max(5),
  answers: z.record(z.string(), z.record(z.string(), z.unknown())).optional().default({}),
  title: z.string().trim().max(140).optional(),
  description: z.string().trim().min(20, "description: mindestens 20 Zeichen").max(5000),
  timing: z.enum(["asap", "1-3m", "3m+", "date", "flexible"]).optional(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  postal_code: z.string().regex(/^\d{5}$/, "postal_code: fünfstellige PLZ").optional(),
  city: z.string().trim().max(80).optional(),
  property_type: z.string().max(40).optional(),
  project_kind: z.string().max(40).optional(),
});
const TenderListArgs = z.object({ status: z.enum(["draft", "published", "bidding_closed", "award_intended", "awarded", "cancelled"]).optional(), limit: z.number().int().min(1).max(50).optional().default(20) });
const TenderArgs = z.object({ tender: z.string().trim().max(60).describe("Ausschreibungsnummer (z. B. A-2026-0001) oder ID") });

const PROPERTY_KEYS = ["einfamilienhaus", "mehrfamilienhaus", "eigentumswohnung", "buerogebaeude", "gewerbe", "hotel", "logistik", "industrie", "einzelhandel", "oeffentlich", "sonstige"];
const KIND_KEYS = ["neubau", "sanierung", "kernsanierung", "modernisierung", "umbau", "erweiterung", "instandhaltung", "energetisch", "einzelgewerk", "gesamtprojekt", "sonstiges"];

/** Baut aus Assistenten-Eingaben einen Gastentwurf; alle Werte sind KI-Vorschläge und müssen bestätigt werden. */
async function buildGuestData(a: z.infer<typeof DraftArgs>) {
  const trades = await activeTrades();
  const chosen = a.services.map((k) => trades.find((t) => t.key === k)).filter((t): t is NonNullable<typeof t> => !!t);
  const unknownKeys = a.services.filter((k) => !trades.some((t) => t.key === k));
  if (!chosen.length) throw invalid(`Unbekannte Leistung(en): ${unknownKeys.join(", ")}. Bitte zuerst search_services verwenden.`);
  const answers: Record<string, Answers> = {}, sources: Record<string, Record<string, string>> = {};
  const missing: string[] = [], dropped: string[] = [];
  for (const t of chosen) {
    const qn = await loadQuestionnaire(t.id);
    const raw = a.answers[t.key] ?? {};
    const clean = sanitizeAiAnswers(qn.questions, raw);
    for (const k of Object.keys(raw)) if (!(k in clean)) dropped.push(`${t.key}.${k}`);
    answers[t.id] = clean;
    sources[t.id] = Object.fromEntries(Object.keys(clean).map((k) => [k, "ai_suggested"]));
    for (const i of validateAnswers(qn.questions, pruneAnswers(qn.questions, clean))) missing.push(`${t.name}: ${qn.questions.find((q) => q.key === i.key)?.label ?? i.key}`);
  }
  const pending = ["beschreibung"];
  if (a.timing) pending.push("termin");
  if (a.postal_code || a.city || a.property_type || a.project_kind) pending.push("ort");
  const data: GuestData = {
    tradeIds: chosen.map((t) => t.id), answers, sources,
    job: { title: a.title ? stripContactData(a.title) : undefined, description: stripContactData(a.description) },
    timing: a.timing ? { when: a.timing, startDate: a.start_date, endDate: a.end_date } : undefined,
    place: { postalCode: a.postal_code, city: a.city?.replace(/[^\p{L} .-]/gu, ""), propertyType: PROPERTY_KEYS.includes(a.property_type ?? "") ? a.property_type : undefined, projectKind: KIND_KEYS.includes(a.project_kind ?? "") ? a.project_kind : undefined },
    aiPending: pending,
  };
  const open: string[] = [...missing];
  if (!a.timing) open.push("Zeitraum der Ausführung");
  if (!a.postal_code) open.push("Postleitzahl");
  if (!a.city) open.push("Ort");
  return { data, chosen, unknownKeys, dropped, open };
}

export const TOOLS: Tool[] = [
  {
    name: "search_services", title: "Leistungen suchen", auth: false,
    description: "Sucht Handwerks- und Bauleistungen (Gewerke) nach Stichworten, z. B. „Trockenbau“, „Bad fliesen“, „Wände streichen“. Liefert service_key für die weiteren Werkzeuge. Ohne query: alle Leistungen.",
    inputSchema: { type: "object", properties: { query: { type: "string", description: "Stichworte auf Deutsch" }, limit: { type: "integer", minimum: 1, maximum: 50 } }, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (args) => {
      const a = SearchArgs.parse(args ?? {});
      const trades = await activeTrades();
      const cats = await db.select().from(schema.tradeCategories);
      const words = a.query.toLowerCase().split(/\s+/).filter((w) => w.length >= 3);
      const scored = trades.map((t) => {
        const hay = [t.name, ...t.keywords].map((x) => x.toLowerCase());
        const name = t.name.toLowerCase();
        let score = words.length ? words.reduce((n, w) => n + (hay.some((h) => h.includes(w) || w.includes(h)) ? 2 : 0) + (name === w ? 3 : name.startsWith(w) ? 1 : 0), 0) : 1;
        if (score > 0 && t.hasQuestionnaire) score += 1; // Leistungen mit Detailfragen bevorzugen
        return { t, score };
      }).filter((x) => x.score > 0).sort((x, y) => y.score - x.score).slice(0, a.limit);
      const items = scored.map(({ t }) => ({ service_key: t.key, name: t.name, category: cats.find((c) => c.id === t.categoryId)?.name, detailed_questionnaire: t.hasQuestionnaire }));
      return ok(items.length ? items.map((i) => `${i.service_key}: ${i.name} (${i.category})`).join("\n") : "Keine passende Leistung gefunden. Andere Stichworte versuchen oder ohne query alle Leistungen auflisten.", { services: items });
    },
  },
  {
    name: "get_questionnaire", title: "Fragenkatalog abrufen", auth: false,
    description: "Liefert die Fragen zu einer Leistung (Schlüssel, Typ, Einheit, erlaubte Optionen, Pflicht, Bedingungen). Antworten für create_job_draft müssen genau diesen Schlüsseln und Optionswerten entsprechen.",
    inputSchema: { type: "object", properties: { service_key: { type: "string" } }, required: ["service_key"], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (args) => {
      const a = QnArgs.parse(args);
      const t = (await activeTrades()).find((x) => x.key === a.service_key);
      if (!t) return fail(`Unbekannte Leistung „${a.service_key}“. Bitte search_services verwenden.`);
      const qn = await loadQuestionnaire(t.id);
      const questions = qn.questions.map(describeQuestion);
      const text = [`Fragen für ${t.name}${qn.generic ? " (allgemeiner Katalog)" : ""}:`, ...questions.map((q) => `- ${q.key} [${q.type}${q.unit ? `, ${q.unit}` : ""}${q.required ? ", Pflicht" : ""}]: ${q.label}${q.options ? ` Optionen: ${q.options.map((o) => o.value).join(", ")}` : ""}${q.shown_only_if ? ` (nur wenn ${q.shown_only_if})` : ""}`),
        "Werte: single_choice = ein Optionswert, multi_choice = Liste von Optionswerten, number = Zahl als Text mit Punkt, boolean = yes/no, unbekannt = \"__unknown__\" (falls allow_unknown)."].join("\n");
      return ok(text, { service_key: t.key, name: t.name, generic: qn.generic, questions, timing_values: TIMINGS.map(([v, l]) => ({ value: v, label: l })), property_types: PROPERTY_KEYS, project_kinds: KIND_KEYS });
    },
  },
  {
    name: "create_job_draft", title: "Auftragsentwurf anlegen", auth: false,
    description: "Legt einen Auftragsentwurf an und gibt einen Link zurück, unter dem der Nutzer alle Angaben prüft, ergänzt und selbst abschickt (ohne Link wird nichts veröffentlicht). Mit persönlichem Schlüssel wird der Entwurf direkt im Konto gespeichert. Nur Angaben des Nutzers übernehmen, nichts erfinden.",
    inputSchema: {
      type: "object", additionalProperties: false, required: ["services", "description"],
      properties: {
        services: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 5, description: "service_key-Werte aus search_services" },
        answers: { type: "object", description: "Je service_key ein Objekt { frage_key: wert } gemäß get_questionnaire", additionalProperties: { type: "object" } },
        title: { type: "string", maxLength: 140 },
        description: { type: "string", minLength: 20, maxLength: 5000, description: "Sachliche Beschreibung ohne Kontaktdaten" },
        timing: { type: "string", enum: ["asap", "1-3m", "3m+", "date", "flexible"] },
        start_date: { type: "string", description: "YYYY-MM-DD, bei timing=date" },
        end_date: { type: "string", description: "YYYY-MM-DD" },
        postal_code: { type: "string", pattern: "^\\d{5}$" }, city: { type: "string" },
        property_type: { type: "string", enum: PROPERTY_KEYS }, project_kind: { type: "string", enum: KIND_KEYS },
      },
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    run: async (args, ctx) => {
      const a = DraftArgs.parse(args);
      const key = ctx.actor ? `mcp:draft:${ctx.actor.userId}` : `mcp:draft:${ctx.ip}`;
      if (!rateLimit(key, ctx.actor ? 30 : 10, 60 * 60_000)) return fail("Zu viele Entwürfe in kurzer Zeit. Bitte später erneut versuchen.");
      const b = await buildGuestData(a);
      const notes = [
        b.unknownKeys.length ? `Unbekannte Leistungen ignoriert: ${b.unknownKeys.join(", ")}.` : "",
        b.dropped.length ? `Ungültige Antworten verworfen: ${b.dropped.join(", ")}.` : "",
        b.open.length ? `Noch offen (der Nutzer ergänzt es im Formular): ${b.open.join("; ")}.` : "Alle Pflichtangaben sind vorhanden.",
      ].filter(Boolean);
      if (ctx.actor) {
        if (!can(ctx.actor.role, "tender.manage")) return fail("Mit diesem Zugang können keine Aufträge angelegt werden (fehlendes Recht „Ausschreibungen erstellen“).");
        const data = await guestToDraftData(b.data, { termsConfirmed: false });
        const [d] = await db.insert(schema.tenderDrafts).values({ organizationId: ctx.actor.orgId, createdById: ctx.actor.userId, mode: "ai", step: "questions", title: data.project?.name, data }).returning();
        await audit(db, { orgId: ctx.actor.orgId, userId: ctx.actor.userId, action: "mcp.draft_created", entity: "tender_draft", entityId: d.id });
        const url = `${ctx.baseUrl}/app/neu/${d.id}?schritt=questions`;
        return ok([`Entwurf im Konto „${ctx.actor.orgName}“ gespeichert (nicht veröffentlicht). Der Nutzer prüft und veröffentlicht ihn hier:`, url, ...notes].join("\n"), { url, draft_id: d.id, published: false, open_items: b.open });
      }
      const { draft } = await createGuestDraft("mcp", b.data);
      await db.update(schema.guestDrafts).set({ step: "fragen" }).where(eq(schema.guestDrafts.id, draft.id));
      const code = await createHandoff(draft.id);
      const url = `${ctx.baseUrl}/auftrag-erstellen/fortsetzen/${code}`;
      return ok([`Entwurf angelegt (nicht veröffentlicht). Bitte gib dem Nutzer diesen Link; er ist ${HANDOFF_TTL_DAYS} Tage gültig und nur einmal nutzbar:`, url,
        "Dort prüft der Nutzer die als KI-Vorschlag markierten Angaben, ergänzt Fotos und schickt den Auftrag nach Registrierung oder Anmeldung selbst ab.", ...notes].join("\n"),
        { url, expires_in_days: HANDOFF_TTL_DAYS, published: false, open_items: b.open });
    },
  },
  {
    name: "list_my_tenders", title: "Meine Ausschreibungen", auth: true,
    description: "Listet die Ausschreibungen der eigenen Organisation mit Status, Frist und Anzahl abgegebener Angebote. Erfordert einen persönlichen Schlüssel.",
    inputSchema: { type: "object", properties: { status: { type: "string", enum: ["draft", "published", "bidding_closed", "award_intended", "awarded", "cancelled"] }, limit: { type: "integer", minimum: 1, maximum: 50 } }, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (args, ctx) => {
      const a = TenderListArgs.parse(args ?? {});
      const actor = ctx.actor!;
      const where = a.status ? and(eq(schema.tenders.organizationId, actor.orgId), eq(schema.tenders.status, a.status)) : eq(schema.tenders.organizationId, actor.orgId);
      const rows = await db.select({ id: schema.tenders.id, number: schema.tenders.number, title: schema.tenders.title, status: schema.tenders.status, bidDeadline: schema.tenders.bidDeadline,
        bids: sql<number>`(select count(*)::int from bids b where b.tender_id = ${schema.tenders.id} and b.status in ('submitted','awarded','rejected'))` })
        .from(schema.tenders).where(where).orderBy(desc(schema.tenders.createdAt)).limit(a.limit);
      const items = rows.map((r) => ({ number: r.number, title: r.title, status: r.status, bid_deadline: r.bidDeadline?.toISOString().slice(0, 10) ?? null, offers: r.bids, url: `${ctx.baseUrl}/app/ausschreibungen/${r.id}` }));
      return ok(items.length ? items.map((i) => `${i.number} · ${i.title} · ${i.status} · Frist ${i.bid_deadline ?? "–"} · ${i.offers} Angebot(e)`).join("\n") : "Keine Ausschreibungen gefunden.", { tenders: items });
    },
  },
  {
    name: "get_tender_offers", title: "Angebotsübersicht", auth: true,
    description: "Zeigt für eine eigene Ausschreibung die abgegebenen Angebote (Betrieb, Nettosumme, Abweichung zum günstigsten Angebot) und den Link zum Preisspiegel. Vergabe und Zahlungen sind nur in der Plattform selbst möglich.",
    inputSchema: { type: "object", properties: { tender: { type: "string", description: "Ausschreibungsnummer (z. B. A-2026-0001) oder ID" } }, required: ["tender"], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (args, ctx) => {
      const a = TenderArgs.parse(args);
      const actor = ctx.actor!;
      if (!can(actor.role, "tender.manage") && !can(actor.role, "tender.award") && !can(actor.role, "controlling.view")) return fail("Keine Berechtigung, Angebote einzusehen.");
      const isUuid = /^[0-9a-f-]{36}$/.test(a.tender);
      const t = await db.query.tenders.findFirst({ where: and(eq(schema.tenders.organizationId, actor.orgId), isUuid ? eq(schema.tenders.id, a.tender) : eq(schema.tenders.number, a.tender)) });
      if (!t) return fail("Ausschreibung nicht gefunden.");
      const bids = await db.select({ net: schema.bids.netTotalCents, status: schema.bids.status, org: schema.organizations.name, submittedAt: schema.bids.submittedAt })
        .from(schema.bids).innerJoin(schema.organizations, eq(schema.organizations.id, schema.bids.contractorOrgId))
        .where(and(eq(schema.bids.tenderId, t.id), inArray(schema.bids.status, ["submitted", "awarded", "rejected"]))).orderBy(asc(schema.bids.netTotalCents));
      const min = bids[0]?.net ?? 0;
      const items = bids.map((b) => ({ contractor: b.org, status: b.status, net_total: formatEUR(b.net), net_total_cents: b.net, above_lowest_pct: min ? Math.round(((b.net - min) / min) * 1000) / 10 : 0 }));
      const url = `${ctx.baseUrl}/app/ausschreibungen/${t.id}/preisspiegel`;
      return ok([`${t.number} · ${t.title} · Status ${t.status}`, ...(items.length ? items.map((i) => `- ${i.contractor}: ${i.net_total} netto (${i.status}${i.above_lowest_pct ? `, +${i.above_lowest_pct} %` : ", günstigstes"})`) : ["Noch keine Angebote."]), `Preisspiegel: ${url}`].join("\n"),
        { tender: { number: t.number, title: t.title, status: t.status }, offers: items, comparison_url: url });
    },
  },
];

// ------------------------------------------------------------------ JSON-RPC
type RpcReq = { jsonrpc: "2.0"; id?: string | number | null; method: string; params?: Record<string, unknown> };
type RpcRes = { jsonrpc: "2.0"; id: string | number | null; result?: unknown; error?: { code: number; message: string; data?: unknown } };

const err = (id: RpcReq["id"], code: number, message: string): RpcRes => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

export function visibleTools(ctx: McpContext) { return TOOLS.filter((t) => !t.auth || ctx.actor); }

export async function handleRpc(msg: RpcReq, ctx: McpContext): Promise<RpcRes | null> {
  if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return err(msg?.id, -32600, "Invalid Request");
  const isNotification = msg.id === undefined || msg.id === null;
  switch (msg.method) {
    case "initialize": {
      const requested = String(msg.params?.protocolVersion ?? "");
      return { jsonrpc: "2.0", id: msg.id!, result: {
        protocolVersion: MCP_PROTOCOL_VERSIONS.includes(requested) ? requested : MCP_PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS + (ctx.actor ? ` Angemeldet als ${ctx.actor.userName} (${ctx.actor.orgName}).` : " Ohne Schlüssel sind nur Leistungssuche, Fragenkatalog und Entwurf mit Link verfügbar."),
      } };
    }
    case "ping": return isNotification ? null : { jsonrpc: "2.0", id: msg.id!, result: {} };
    case "tools/list":
      return { jsonrpc: "2.0", id: msg.id!, result: { tools: visibleTools(ctx).map(({ name, title, description, inputSchema, annotations }) => ({ name, title, description, inputSchema, annotations })) } };
    case "tools/call": {
      const name = String(msg.params?.name ?? "");
      const tool = TOOLS.find((t) => t.name === name);
      if (!tool) return err(msg.id, -32602, `Unbekanntes Werkzeug: ${name}`);
      if (tool.auth && !ctx.actor) return { jsonrpc: "2.0", id: msg.id!, result: fail("Dieses Werkzeug erfordert einen persönlichen Schlüssel (Profil → KI-Assistenten verbinden).") };
      if (!rateLimit(`mcp:call:${ctx.actor?.userId ?? ctx.ip}`, 120, 60_000)) return { jsonrpc: "2.0", id: msg.id!, result: fail("Zu viele Anfragen. Bitte kurz warten.") };
      try {
        return { jsonrpc: "2.0", id: msg.id!, result: await tool.run(msg.params?.arguments ?? {}, ctx) };
      } catch (e) {
        if (e instanceof z.ZodError) return { jsonrpc: "2.0", id: msg.id!, result: fail(`Ungültige Eingabe: ${e.issues.map((i) => `${i.path.join(".") || "(Eingabe)"}: ${i.message}`).join("; ")}`) };
        if (e instanceof AppError) return { jsonrpc: "2.0", id: msg.id!, result: fail(e.message) };
        console.error("MCP-Fehler", e);
        return { jsonrpc: "2.0", id: msg.id!, result: fail("Interner Fehler. Bitte später erneut versuchen.") };
      }
    }
    default:
      if (isNotification) return null; // z. B. notifications/initialized
      return err(msg.id, -32601, `Methode nicht unterstützt: ${msg.method}`);
  }
}
