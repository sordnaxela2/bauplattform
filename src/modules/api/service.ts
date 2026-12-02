/**
 * Lesende API v1. Jede Abfrage ist auf die Organisation des API-Schlüssels beschränkt;
 * fremde Datensätze sind nicht auffindbar (404). Beträge in Cent (Integer), Währung EUR.
 */
import { and, asc, eq, gte, lte, ne, or, sql, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { db, schema } from "@/db";
import { invalid, notFound } from "@/lib/errors";
import { lineTotal } from "@/lib/money";
import { encodeCursor, type Cursor } from "./cursor";

export type Page<T> = { data: T[]; next_cursor: string | null };

/**
 * Keyset-Paginierung. Der Zeitstempel wird als Text in voller Postgres-Genauigkeit (Mikrosekunden) im Cursor
 * geführt, damit bei gleichen Millisekunden weder Zeilen doppelt noch verloren gehen.
 */
function afterCursor(t: PgColumn | SQL, idCol: PgColumn, c: Cursor | null): SQL | undefined {
  if (!c) return undefined;
  return sql`(${t} > ${c.t}::timestamptz or (${t} = ${c.t}::timestamptz and ${idCol} > ${c.id}::uuid))`;
}
const cursorText = (t: PgColumn | SQL) => sql<string>`(${t})::text`;

function page<R extends { cur: string }, T>(rows: R[], limit: number, map: (r: R) => T, id: (r: R) => string): Page<T> {
  const more = rows.length > limit;
  const slice = more ? rows.slice(0, limit) : rows;
  const last = slice.at(-1);
  return { data: slice.map(map), next_cursor: more && last ? encodeCursor({ t: last.cur, id: id(last) }) : null };
}

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const uuidOk = (s: string | null) => !s || /^[0-9a-f-]{36}$/i.test(s);

// ---------------------------------------------------------------- Projekte

export async function listProjects(orgId: string, q: { cursor: Cursor | null; limit: number }) {
  const rows = await db.select({ p: schema.projects, cur: cursorText(schema.projects.createdAt) }).from(schema.projects)
    .where(and(eq(schema.projects.organizationId, orgId), afterCursor(schema.projects.createdAt, schema.projects.id, q.cursor)))
    .orderBy(asc(schema.projects.createdAt), asc(schema.projects.id)).limit(q.limit + 1);
  return page(rows, q.limit, ({ p }) => ({
    id: p.id, name: p.name, project_kind: p.projectKind, property_type: p.propertyType, street: p.street, postal_code: p.postalCode, city: p.city,
    units: p.units, start_date: p.startDate, end_date: p.endDate, budget_cents: p.budgetCents, currency: "EUR", is_demo: p.isDemo,
    created_at: iso(p.createdAt), updated_at: iso(p.updatedAt),
  }), (r) => r.p.id);
}

// ---------------------------------------------------------------- Ausschreibungen

export async function listTenders(orgId: string, q: { cursor: Cursor | null; limit: number; status: string | null; projectId: string | null; updatedSince: Date | null }) {
  if (!uuidOk(q.projectId)) throw invalid("project_id ist keine gültige ID.");
  if (q.status && !(schema.tenderStatus.enumValues as readonly string[]).includes(q.status)) throw invalid(`status muss einer der Werte ${schema.tenderStatus.enumValues.join(", ")} sein.`);
  const rows = await db.select({ t: schema.tenders, trade: schema.trades.name, cur: cursorText(schema.tenders.createdAt), bids: sql<number>`(select count(*)::int from bids b where b.tender_id = ${schema.tenders.id} and b.status <> 'draft')` })
    .from(schema.tenders).innerJoin(schema.trades, eq(schema.trades.id, schema.tenders.tradeId))
    .where(and(
      eq(schema.tenders.organizationId, orgId),
      q.status ? eq(schema.tenders.status, q.status as (typeof schema.tenderStatus.enumValues)[number]) : undefined,
      q.projectId ? eq(schema.tenders.projectId, q.projectId) : undefined,
      q.updatedSince ? sql`${schema.tenders.updatedAt} >= ${q.updatedSince.toISOString()}::timestamptz` : undefined,
      afterCursor(schema.tenders.createdAt, schema.tenders.id, q.cursor),
    )).orderBy(asc(schema.tenders.createdAt), asc(schema.tenders.id)).limit(q.limit + 1);
  return page(rows, q.limit, ({ t, trade, bids }) => tenderJson(t, trade, Number(bids)), (r) => r.t.id);
}

function tenderJson(t: typeof schema.tenders.$inferSelect, trade: string, bidCount: number) {
  return {
    id: t.id, number: t.number, title: t.title, project_id: t.projectId, trade, status: t.status, visibility: t.visibility, contract_type: t.contractType,
    bid_deadline: iso(t.bidDeadline), execution_start: t.executionStart, execution_end: t.executionEnd, estimated_volume_cents: t.estimatedVolumeCents,
    retention_bp: t.retentionBp, payment_terms_days: t.paymentTermsDays, bids_received: bidCount, currency: "EUR", is_demo: t.isDemo,
    published_at: iso(t.publishedAt), created_at: iso(t.createdAt), updated_at: iso(t.updatedAt),
  };
}

export async function getTender(orgId: string, id: string) {
  if (!uuidOk(id)) throw notFound();
  const [row] = await db.select({ t: schema.tenders, trade: schema.trades.name, bids: sql<number>`(select count(*)::int from bids b where b.tender_id = ${schema.tenders.id} and b.status <> 'draft')` })
    .from(schema.tenders).innerJoin(schema.trades, eq(schema.trades.id, schema.tenders.tradeId))
    .where(and(eq(schema.tenders.id, id), eq(schema.tenders.organizationId, orgId)));
  if (!row) throw notFound();
  return { ...tenderJson(row.t, row.trade, Number(row.bids)), description: row.t.description };
}

// ---------------------------------------------------------------- Angebote

/** Sichtbar: eingereichte Angebote auf eigene Ausschreibungen (Auftraggeber) und eigene Angebote (Handwerker). */
const bidVisible = (orgId: string) => or(and(eq(schema.tenders.organizationId, orgId), ne(schema.bids.status, "draft")), eq(schema.bids.contractorOrgId, orgId));

export async function listBids(orgId: string, q: { cursor: Cursor | null; limit: number; tenderId: string | null; projectId: string | null; from: Date | null; to: Date | null; status: string | null }) {
  if (!uuidOk(q.tenderId) || !uuidOk(q.projectId)) throw invalid("tender_id/project_id ist keine gültige ID.");
  if (q.status && !(schema.bidStatus.enumValues as readonly string[]).includes(q.status)) throw invalid(`status muss einer der Werte ${schema.bidStatus.enumValues.join(", ")} sein.`);
  // Sortierung nach Eingang (submitted_at), Entwürfe eigener Angebote nach Anlage
  const sortCol = sql`coalesce(${schema.bids.submittedAt}, ${schema.bids.createdAt})`;
  const rows = await db.select({ b: schema.bids, t: schema.tenders, contractor: schema.organizations.name, cur: cursorText(sortCol) })
    .from(schema.bids).innerJoin(schema.tenders, eq(schema.tenders.id, schema.bids.tenderId)).innerJoin(schema.organizations, eq(schema.organizations.id, schema.bids.contractorOrgId))
    .where(and(
      bidVisible(orgId),
      q.tenderId ? eq(schema.bids.tenderId, q.tenderId) : undefined,
      q.projectId ? eq(schema.tenders.projectId, q.projectId) : undefined,
      q.status ? eq(schema.bids.status, q.status as (typeof schema.bidStatus.enumValues)[number]) : undefined,
      q.from ? sql`${schema.bids.submittedAt} >= ${q.from.toISOString()}::timestamptz` : undefined,
      q.to ? sql`${schema.bids.submittedAt} <= ${q.to.toISOString()}::timestamptz` : undefined,
      afterCursor(sortCol, schema.bids.id, q.cursor),
    )).orderBy(sortCol, asc(schema.bids.id)).limit(q.limit + 1);
  return page(rows, q.limit, (r) => bidJson(r.b, r.t, r.contractor), (r) => r.b.id);
}

function bidJson(b: typeof schema.bids.$inferSelect, t: typeof schema.tenders.$inferSelect, contractor: string) {
  return {
    id: b.id, tender: { id: t.id, number: t.number, title: t.title, project_id: t.projectId }, contractor: { id: b.contractorOrgId, name: contractor },
    status: b.status, version: b.version, is_alternative: b.isAlternative, net_total_cents: b.netTotalCents, discount_bp: b.discountBp,
    cash_discount_bp: b.cashDiscountBp, cash_discount_days: b.cashDiscountDays, valid_until: b.validUntil, execution_start: b.executionStart, execution_end: b.executionEnd,
    notes: b.notes, deviations: b.deviations, currency: "EUR", submitted_at: iso(b.submittedAt), updated_at: iso(b.updatedAt),
  };
}

export async function getBid(orgId: string, id: string) {
  if (!uuidOk(id)) throw notFound();
  const [row] = await db.select({ b: schema.bids, t: schema.tenders, contractor: schema.organizations.name })
    .from(schema.bids).innerJoin(schema.tenders, eq(schema.tenders.id, schema.bids.tenderId)).innerJoin(schema.organizations, eq(schema.organizations.id, schema.bids.contractorOrgId))
    .where(and(eq(schema.bids.id, id), bidVisible(orgId)));
  if (!row) throw notFound();
  const items = await db.select({ i: schema.bidItems, boq: schema.billOfQuantitiesItems }).from(schema.bidItems)
    .innerJoin(schema.billOfQuantitiesItems, eq(schema.billOfQuantitiesItems.id, schema.bidItems.boqItemId))
    .where(eq(schema.bidItems.bidId, id)).orderBy(asc(schema.billOfQuantitiesItems.sortOrder));
  return {
    ...bidJson(row.b, row.t, row.contractor),
    items: items.map(({ i, boq }) => ({
      ordinal: boq.ordinal, short_text: boq.shortText, item_type: boq.itemType, quantity: boq.quantity, unit: boq.unit,
      unit_price_cents: i.unitPriceCents, total_cents: i.unitPriceCents == null ? null : lineTotal(boq.quantity, i.unitPriceCents), note: i.note,
    })),
  };
}

// ---------------------------------------------------------------- Rechnungen

const INVOICE_LIST_STATUSES = schema.invoiceStatus.enumValues as readonly string[];

export async function listInvoices(orgId: string, q: { cursor: Cursor | null; limit: number; direction: "incoming" | "outgoing"; from: string | null; to: string | null; status: string | null; projectId: string | null }) {
  if (q.status && !INVOICE_LIST_STATUSES.includes(q.status)) throw invalid(`status muss einer der Werte ${INVOICE_LIST_STATUSES.join(", ")} sein.`);
  if (!uuidOk(q.projectId)) throw invalid("project_id ist keine gültige ID.");
  const incoming = q.direction === "incoming";
  const rows = await db.select({ i: schema.invoices, cur: cursorText(schema.invoices.createdAt), partner: schema.organizations.name, projectId: schema.contracts.projectId, contractNo: schema.contracts.number })
    .from(schema.invoices)
    .innerJoin(schema.organizations, eq(schema.organizations.id, incoming ? schema.invoices.issuerOrgId : schema.invoices.recipientOrgId))
    .leftJoin(schema.contracts, eq(schema.contracts.id, schema.invoices.contractId))
    .where(and(
      incoming ? and(eq(schema.invoices.recipientOrgId, orgId), ne(schema.invoices.status, "draft")) : eq(schema.invoices.issuerOrgId, orgId),
      q.from ? gte(schema.invoices.issueDate, q.from) : undefined,
      q.to ? lte(schema.invoices.issueDate, q.to) : undefined,
      q.status ? eq(schema.invoices.status, q.status as (typeof schema.invoiceStatus.enumValues)[number]) : undefined,
      q.projectId ? eq(schema.contracts.projectId, q.projectId) : undefined,
      afterCursor(schema.invoices.createdAt, schema.invoices.id, q.cursor),
    )).orderBy(asc(schema.invoices.createdAt), asc(schema.invoices.id)).limit(q.limit + 1);
  return page(rows, q.limit, (r) => invoiceJson(r.i, r.partner, incoming, r.projectId, r.contractNo), (r) => r.i.id);
}

function invoiceJson(i: typeof schema.invoices.$inferSelect, partner: string, incoming: boolean, projectId: string | null, contractNo: string | null) {
  return {
    id: i.id, number: i.number, type: i.type, sequence_no: i.sequenceNo, status: i.status, direction: incoming ? "incoming" : "outgoing",
    [incoming ? "issuer" : "recipient"]: { id: incoming ? i.issuerOrgId : i.recipientOrgId, name: partner },
    contract: i.contractId ? { id: i.contractId, number: contractNo } : null, project_id: projectId,
    issue_date: i.issueDate, due_date: i.dueDate, service_period_start: i.servicePeriodStart, service_period_end: i.servicePeriodEnd,
    cumulative_net_cents: i.cumulativeNetCents, previous_net_cents: i.previousNetCents, net_cents: i.periodNetCents, retention_cents: i.retentionCents,
    vat_bp: i.vatBp, vat_cents: i.vatCents, gross_cents: i.grossCents, payable_cents: i.payableCents, paid_cents: i.paidCents,
    reverse_charge_13b: i.reverseCharge13b, corrects_invoice_id: i.correctsInvoiceId, sha256: i.finalSha256, currency: "EUR", is_demo: i.isDemo,
    finalized_at: iso(i.finalizedAt), created_at: iso(i.createdAt), updated_at: iso(i.updatedAt),
  };
}

export async function getInvoice(orgId: string, id: string) {
  if (!uuidOk(id)) throw notFound();
  const inv = await db.query.invoices.findFirst({ where: and(eq(schema.invoices.id, id), or(eq(schema.invoices.issuerOrgId, orgId), and(eq(schema.invoices.recipientOrgId, orgId), ne(schema.invoices.status, "draft")))) });
  if (!inv) throw notFound();
  const incoming = inv.recipientOrgId === orgId && inv.issuerOrgId !== orgId;
  const partnerId = incoming ? inv.issuerOrgId : inv.recipientOrgId;
  const [partner, contract, items, payments] = await Promise.all([
    partnerId ? db.query.organizations.findFirst({ where: eq(schema.organizations.id, partnerId) }) : null,
    inv.contractId ? db.query.contracts.findFirst({ where: eq(schema.contracts.id, inv.contractId) }) : null,
    db.select().from(schema.invoiceItems).where(eq(schema.invoiceItems.invoiceId, id)).orderBy(asc(schema.invoiceItems.sortOrder)),
    db.select().from(schema.payments).where(eq(schema.payments.invoiceId, id)).orderBy(asc(schema.payments.paidOn)),
  ]);
  return {
    ...invoiceJson(inv, partner?.name ?? "", incoming, contract?.projectId ?? null, contract?.number ?? null),
    calculation_steps: ((inv.calculation as { steps?: { label: string; cents: number }[] })?.steps ?? []).map((s) => ({ label: s.label, cents: s.cents })),
    items: items.map((l) => ({
      ordinal: l.ordinal, short_text: l.shortText, unit: l.unit, contract_quantity: l.contractQuantity, previous_quantity: l.previousQuantity,
      cumulative_quantity: l.cumulativeQuantity, unit_price_cents: l.unitPriceCents, cumulative_net_cents: l.cumulativeNetCents,
    })),
    payments: payments.map((p) => ({ amount_cents: p.amountCents, paid_on: p.paidOn, reference: p.reference })),
  };
}

