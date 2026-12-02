import { BRAND } from "@/lib/brand";
/** OpenAPI-3.1-Beschreibung der lesenden API v1 (ausgeliefert unter /api/v1/openapi.json). */
const pageParams = [
  { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 200, default: 50 }, description: "Einträge pro Seite" },
  { name: "cursor", in: "query", schema: { type: "string" }, description: "Wert von next_cursor der vorherigen Seite" },
];
const id = (name = "id") => ({ name, in: "path", required: true, schema: { type: "string", format: "uuid" } });
const q = (name: string, description: string, schema: object = { type: "string" }) => ({ name, in: "query", schema, description });
const list = (ref: string) => ({
  "200": { description: "Seite", content: { "application/json": { schema: { type: "object", properties: { data: { type: "array", items: { $ref: `#/components/schemas/${ref}` } }, next_cursor: { type: ["string", "null"] } } } } } },
  ...errors,
});
const one = (ref: string) => ({ "200": { description: "OK", content: { "application/json": { schema: { $ref: `#/components/schemas/${ref}` } } } }, ...errors, "404": { $ref: "#/components/responses/Error" } });
const errors = { "400": { $ref: "#/components/responses/Error" }, "401": { $ref: "#/components/responses/Error" }, "403": { $ref: "#/components/responses/Error" }, "429": { $ref: "#/components/responses/Error" } };
const money = { type: "integer", description: "Betrag in Cent (EUR)" };

export const openApiSpec = {
  openapi: "3.1.0",
  info: {
    title: `${BRAND.name} API`, version: "1.0.0",
    description: "Lesender Zugriff für eigene Systeme (ERP, AVA, Buchhaltung, Controlling). Authentifizierung mit einem API-Schlüssel der Organisation (Bearer bpk_…), angelegt unter „API & Integrationen“. Beträge in Cent, Mengen als Dezimal-String, Prozentsätze in Basispunkten (100 = 1 %). Zeitpunkte in ISO 8601 (UTC). Höchstens 120 Anfragen pro Minute je Schlüssel.",
  },
  servers: [{ url: "/api/v1" }],
  security: [{ bearer: [] }],
  paths: {
    "/me": { get: { summary: "Schlüssel prüfen", responses: { "200": { description: "Organisation und Berechtigungen" }, ...errors } } },
    "/projects": { get: { summary: "Projekte (read:projects)", parameters: pageParams, responses: list("Project") } },
    "/tenders": { get: { summary: "Eigene Ausschreibungen (read:tenders)", parameters: [...pageParams, q("status", "draft, published, bidding_closed, award_intended, awarded, cancelled"), q("project_id", "Projekt", { type: "string", format: "uuid" }), q("updated_since", "Nur seit diesem Zeitpunkt geänderte", { type: "string", format: "date-time" })], responses: list("Tender") } },
    "/tenders/{id}": { get: { summary: "Ausschreibung", parameters: [id()], responses: one("Tender") } },
    "/bids": { get: { summary: "Angebote (read:bids)", description: "Auftraggeber: eingereichte Angebote auf eigene Ausschreibungen. Handwerker: eigene Angebote. Sortiert nach Eingang. Beispiel Wochenabruf: ?submitted_from=2026-11-23&submitted_to=2026-11-29", parameters: [...pageParams, q("submitted_from", "Eingang ab (Datum oder Zeitpunkt)"), q("submitted_to", "Eingang bis (Datum = einschließlich ganzer Tag)"), q("tender_id", "Ausschreibung", { type: "string", format: "uuid" }), q("project_id", "Projekt", { type: "string", format: "uuid" }), q("status", "draft, submitted, withdrawn, awarded, rejected")], responses: list("Bid") } },
    "/bids/{id}": { get: { summary: "Angebot mit Positionen", parameters: [id()], responses: one("BidDetail") } },
    "/invoices": { get: { summary: "Rechnungen (read:invoices)", parameters: [...pageParams, q("direction", "incoming (Eingang, Standard für Auftraggeber) oder outgoing"), q("issued_from", "Rechnungsdatum ab", { type: "string", format: "date" }), q("issued_to", "Rechnungsdatum bis", { type: "string", format: "date" }), q("status", "Rechnungsstatus"), q("project_id", "Projekt", { type: "string", format: "uuid" })], responses: list("Invoice") } },
    "/invoices/{id}": { get: { summary: "Rechnung mit Positionen, Rechenschritten und Zahlungen", parameters: [id()], responses: one("Invoice") } },
    "/invoices/{id}/xrechnung": { get: { summary: "XRechnung 3.0 (UBL-XML)", parameters: [id()], responses: { "200": { description: "XML", content: { "application/xml": {} } }, ...errors, "404": { $ref: "#/components/responses/Error" } } } },
  },
  components: {
    securitySchemes: { bearer: { type: "http", scheme: "bearer", description: "API-Schlüssel bpk_…" } },
    responses: { Error: { description: "Fehler", content: { "application/json": { schema: { type: "object", properties: { error: { type: "object", properties: { code: { type: "string" }, message: { type: "string" } } } } } } } } },
    schemas: {
      Project: { type: "object", properties: { id: { type: "string", format: "uuid" }, name: { type: "string" }, city: { type: "string" }, postal_code: { type: "string" }, units: { type: ["integer", "null"] }, budget_cents: { ...money, type: ["integer", "null"] }, created_at: { type: "string", format: "date-time" } } },
      Tender: { type: "object", properties: { id: { type: "string", format: "uuid" }, number: { type: "string" }, title: { type: "string" }, project_id: { type: "string", format: "uuid" }, trade: { type: "string" }, status: { type: "string" }, bid_deadline: { type: ["string", "null"], format: "date-time" }, bids_received: { type: "integer" }, estimated_volume_cents: { ...money, type: ["integer", "null"] } } },
      Bid: { type: "object", properties: { id: { type: "string", format: "uuid" }, tender: { type: "object" }, contractor: { type: "object", properties: { id: { type: "string" }, name: { type: "string" } } }, status: { type: "string" }, version: { type: "integer" }, net_total_cents: money, discount_bp: { type: "integer" }, valid_until: { type: ["string", "null"], format: "date" }, submitted_at: { type: ["string", "null"], format: "date-time" } } },
      BidDetail: { allOf: [{ $ref: "#/components/schemas/Bid" }, { type: "object", properties: { items: { type: "array", items: { type: "object", properties: { ordinal: { type: "string" }, short_text: { type: "string" }, quantity: { type: "string" }, unit: { type: "string" }, unit_price_cents: { type: ["integer", "null"] }, total_cents: { type: ["integer", "null"] } } } } } }] },
      Invoice: { type: "object", properties: { id: { type: "string", format: "uuid" }, number: { type: ["string", "null"] }, type: { type: "string" }, status: { type: "string" }, direction: { type: "string" }, issue_date: { type: ["string", "null"], format: "date" }, net_cents: money, vat_cents: money, gross_cents: money, retention_cents: money, payable_cents: money, paid_cents: money, reverse_charge_13b: { type: "boolean" }, sha256: { type: ["string", "null"] } } },
    },
  },
} as const;
