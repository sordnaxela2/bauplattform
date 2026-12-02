import { and, asc, desc, eq, inArray, notInArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { assertCan, type Actor } from "@/lib/actor";
import { audit } from "@/lib/audit";
import { invalid, notFound } from "@/lib/errors";
import { normalizeQty, percentOf, formatEUR } from "@/lib/money";
import { CERT_48B } from "@/lib/labels";
import { nextNumber } from "@/lib/sequences";
import { sha256, stableStringify } from "@/lib/hash";
import { calculateInvoice, type InvoiceLineInput } from "./calc";

const LOCKED: (typeof schema.invoiceStatus.enumValues)[number][] = ["submitted", "technically_approved", "commercially_approved", "payment_released", "partially_paid", "paid", "rejected", "cancelled"];
const COUNTING: (typeof schema.invoiceStatus.enumValues)[number][] = ["submitted", "technically_approved", "commercially_approved", "payment_released", "partially_paid", "paid"];

/** Letzte abgerechnete (nicht stornierte/abgelehnte) Rechnung eines Vertrags. */
async function previousInvoice(contractId: string, excludeId?: string) {
  const rows = await db.select().from(schema.invoices)
    .where(and(eq(schema.invoices.contractId, contractId), inArray(schema.invoices.status, COUNTING)))
    .orderBy(desc(schema.invoices.sequenceNo));
  return rows.find((r) => r.id !== excludeId && r.type !== "cancellation") ?? null;
}

async function previousQuantities(prevId: string | null) {
  if (!prevId) return new Map<string, string>();
  const rows = await db.select().from(schema.invoiceItems).where(eq(schema.invoiceItems.invoiceId, prevId));
  return new Map(rows.filter((r) => r.contractItemId).map((r) => [r.contractItemId!, r.cumulativeQuantity]));
}

async function buildCalc(contractId: string, cumulative: Record<string, string>, excludeInvoiceId?: string) {
  const contract = await db.query.contracts.findFirst({ where: eq(schema.contracts.id, contractId) });
  if (!contract) throw notFound();
  const items = await db.select().from(schema.contractItems).where(eq(schema.contractItems.contractId, contractId)).orderBy(asc(schema.contractItems.sortOrder));
  const prev = await previousInvoice(contractId, excludeInvoiceId);
  const prevQ = await previousQuantities(prev?.id ?? null);
  const lines: InvoiceLineInput[] = items.map((i) => ({
    contractItemId: i.id, ordinal: i.ordinal, shortText: i.shortText, unit: i.unit, contractQuantity: i.quantity, unitPriceCents: i.unitPriceCents,
    previousQuantity: prevQ.get(i.id) ?? "0", cumulativeQuantity: cumulative[i.id] != null ? normalizeQty(cumulative[i.id]) : prevQ.get(i.id) ?? "0",
  }));
  const prevAfterRetention = prev ? prev.cumulativeNetCents - prev.retentionCents : 0;
  const calc = calculateInvoice({ lines, discountBp: contract.discountBp, retentionBp: contract.retentionBp, vatBp: contract.vatBp, reverseCharge13b: contract.reverseCharge13b, previousCumulativeAfterRetentionCents: prevAfterRetention });
  return { contract, items, prev, calc };
}

export async function createProgressInvoice(actor: Actor, contractId: string, opts: { type?: "progress" | "final"; cumulative?: Record<string, string>; servicePeriodStart?: string; servicePeriodEnd?: string } = {}) {
  assertCan(actor, "invoice.create");
  const contract = await db.query.contracts.findFirst({ where: and(eq(schema.contracts.id, contractId), eq(schema.contracts.contractorOrgId, actor.orgId)) });
  if (!contract) throw notFound("Auftrag nicht gefunden.");
  const open = await db.query.invoices.findFirst({ where: and(eq(schema.invoices.contractId, contractId), eq(schema.invoices.status, "draft")) });
  if (open) return open;
  const finalExists = await db.query.invoices.findFirst({ where: and(eq(schema.invoices.contractId, contractId), eq(schema.invoices.type, "final"), inArray(schema.invoices.status, COUNTING)) });
  if (finalExists) throw invalid("Für diesen Auftrag wurde bereits eine Schlussrechnung gestellt.");
  const { calc, prev } = await buildCalc(contractId, opts.cumulative ?? {});
  const seq = prev ? prev.sequenceNo + 1 : 1;
  return db.transaction(async (tx) => {
    const [inv] = await tx.insert(schema.invoices).values({
      contractId, issuerOrgId: actor.orgId, recipientOrgId: contract.clientOrgId, type: opts.type ?? "progress", sequenceNo: seq, status: "draft",
      servicePeriodStart: opts.servicePeriodStart ?? null, servicePeriodEnd: opts.servicePeriodEnd ?? null, vatBp: contract.vatBp, reverseCharge13b: contract.reverseCharge13b,
      cumulativeNetCents: calc.cumulativeNetCents, previousNetCents: calc.previousNetCents, periodNetCents: calc.periodNetCents, retentionCents: calc.retentionCents,
      vatCents: calc.vatCents, grossCents: calc.grossCents, payableCents: calc.payableCents, calculation: { steps: calc.steps, warnings: calc.warnings }, isDemo: contract.isDemo,
    }).returning();
    await tx.insert(schema.invoiceItems).values(calc.lines.map((l, i) => ({
      invoiceId: inv.id, contractItemId: l.contractItemId, ordinal: l.ordinal, shortText: l.shortText, unit: l.unit, contractQuantity: l.contractQuantity,
      unitPriceCents: l.unitPriceCents, cumulativeQuantity: l.cumulativeQuantity, previousQuantity: l.previousQuantity, cumulativeNetCents: l.cumulativeNetCents, sortOrder: i,
    })));
    await audit(tx, { orgId: actor.orgId, userId: actor.userId, action: "invoice.draft_created", entity: "invoice", entityId: inv.id });
    return inv;
  });
}

/** Rechnungsentwurf neu berechnen (deterministisch) mit neuen kumulierten Mengen. */
export async function updateInvoiceDraft(actor: Actor, invoiceId: string, patch: { cumulative?: Record<string, string>; servicePeriodStart?: string | null; servicePeriodEnd?: string | null; type?: "progress" | "final" }) {
  assertCan(actor, "invoice.create");
  const inv = await db.query.invoices.findFirst({ where: and(eq(schema.invoices.id, invoiceId), eq(schema.invoices.issuerOrgId, actor.orgId)) });
  if (!inv) throw notFound("Rechnung nicht gefunden.");
  if (inv.status !== "draft") throw invalid("Eingereichte Rechnungen können nicht geändert werden. Bitte eine Rechnungskorrektur bzw. Stornorechnung erstellen.");
  for (const [k, v] of Object.entries(patch.cumulative ?? {})) if (!/^\d+(\.\d+)?$/.test(v)) throw invalid(`Ungültige Menge bei Position ${k}.`);
  const current = await db.select().from(schema.invoiceItems).where(eq(schema.invoiceItems.invoiceId, invoiceId));
  const cumulative = Object.fromEntries(current.filter((c) => c.contractItemId).map((c) => [c.contractItemId!, c.cumulativeQuantity]));
  Object.assign(cumulative, patch.cumulative ?? {});
  const { calc } = await buildCalc(inv.contractId!, cumulative, inv.id);
  await db.transaction(async (tx) => {
    await tx.delete(schema.invoiceItems).where(eq(schema.invoiceItems.invoiceId, invoiceId));
    await tx.insert(schema.invoiceItems).values(calc.lines.map((l, i) => ({
      invoiceId, contractItemId: l.contractItemId, ordinal: l.ordinal, shortText: l.shortText, unit: l.unit, contractQuantity: l.contractQuantity,
      unitPriceCents: l.unitPriceCents, cumulativeQuantity: l.cumulativeQuantity, previousQuantity: l.previousQuantity, cumulativeNetCents: l.cumulativeNetCents, sortOrder: i,
    })));
    await tx.update(schema.invoices).set({
      cumulativeNetCents: calc.cumulativeNetCents, previousNetCents: calc.previousNetCents, periodNetCents: calc.periodNetCents, retentionCents: calc.retentionCents,
      vatCents: calc.vatCents, grossCents: calc.grossCents, payableCents: calc.payableCents, calculation: { steps: calc.steps, warnings: calc.warnings },
      servicePeriodStart: patch.servicePeriodStart !== undefined ? patch.servicePeriodStart : inv.servicePeriodStart,
      servicePeriodEnd: patch.servicePeriodEnd !== undefined ? patch.servicePeriodEnd : inv.servicePeriodEnd,
      type: patch.type ?? inv.type, updatedAt: new Date(),
    }).where(eq(schema.invoices.id, invoiceId));
  });
  return calc;
}

/** Bagatellgrenze § 48 Abs. 2 Satz 1 Nr. 1 EStG (Gegenleistungen je Leistendem und Kalenderjahr). */
export const BAUABZUG_LIMIT_CENTS = 500_000;
export const BAUABZUG_BP = 1500;

/**
 * Bauabzugsteuer § 48 EStG aus Sicht des Leistungsempfängers: ohne gültige Freistellungsbescheinigung (§ 48b)
 * sind 15 % der Gegenleistung (brutto) einzubehalten und anzumelden, außer die Bagatellgrenze wird nicht überschritten.
 * Private Auftraggeber sind nicht betroffen (keine Unternehmer). Die Plattform behält nichts ein, sie weist nur hin.
 */
export async function withholdingCheck(inv: typeof schema.invoices.$inferSelect): Promise<{ level: "ok" | "warning" | "error"; message: string; withholdCents: number } | null> {
  if (!inv.recipientOrgId || inv.type === "cancellation") return null;
  const recipient = await db.query.organizations.findFirst({ where: eq(schema.organizations.id, inv.recipientOrgId) });
  if (!recipient || recipient.clientType === "privat") return null;
  const today = new Date().toISOString().slice(0, 10);
  const certs = await db.select().from(schema.certifications).where(and(eq(schema.certifications.organizationId, inv.issuerOrgId), eq(schema.certifications.kind, CERT_48B)));
  const valid = certs.find((c) => c.validUntil && c.validUntil >= today);
  if (valid) return { level: "ok", message: `Freistellungsbescheinigung § 48b EStG hinterlegt, gültig bis ${new Date(valid.validUntil!).toLocaleDateString("de-DE")}${valid.title !== valid.kind ? ` (${valid.title})` : ""}. Echtheit bitte beim BZSt prüfen und Kopie aufbewahren.`, withholdCents: 0 };
  const year = (inv.issueDate ?? today).slice(0, 4);
  const all = await db.select({ id: schema.invoices.id, grossCents: schema.invoices.grossCents, issueDate: schema.invoices.issueDate }).from(schema.invoices)
    .where(and(eq(schema.invoices.issuerOrgId, inv.issuerOrgId), eq(schema.invoices.recipientOrgId, inv.recipientOrgId), inArray(schema.invoices.status, COUNTING)));
  const yearTotal = all.filter((x) => x.id !== inv.id && (x.issueDate ?? "").startsWith(year)).reduce((a, x) => a + x.grossCents, 0) + inv.grossCents;
  const expired = certs.length > 0 ? " (hinterlegte Bescheinigung abgelaufen)" : "";
  if (yearTotal <= BAUABZUG_LIMIT_CENTS) return { level: "ok", message: `Keine gültige Freistellungsbescheinigung${expired}, Gegenleistungen ${year} bisher ${formatEUR(yearTotal)} – Bagatellgrenze 5.000 € nicht überschritten.`, withholdCents: 0 };
  return { level: "warning", withholdCents: percentOf(inv.grossCents, BAUABZUG_BP), message: `Bauabzugsteuer: Keine gültige Freistellungsbescheinigung § 48b EStG${expired}. Bei Zahlung 15 % = ${formatEUR(percentOf(inv.grossCents, BAUABZUG_BP))} einbehalten, bis zum 10. des Folgemonats beim Finanzamt des Leistenden anmelden und abführen (§ 48a EStG) – sonst Haftung.` };
}

/** Prüfungen beim Einreichen und bei der Rechnungsprüfung (automatischer Abgleich). */
export async function invoiceChecks(invoiceId: string) {
  const inv = await db.query.invoices.findFirst({ where: eq(schema.invoices.id, invoiceId) });
  if (!inv?.contractId) return [];
  const contract = await db.query.contracts.findFirst({ where: eq(schema.contracts.id, inv.contractId) });
  const items = await db.select().from(schema.invoiceItems).where(eq(schema.invoiceItems.invoiceId, invoiceId));
  const cItems = await db.select().from(schema.contractItems).where(eq(schema.contractItems.contractId, inv.contractId));
  const checks: { level: "ok" | "warning" | "error"; message: string }[] = [];
  // Preise = Vertragspreise
  const priceMismatch = items.filter((i) => { const c = cItems.find((x) => x.id === i.contractItemId); return !c || c.unitPriceCents !== i.unitPriceCents; });
  checks.push(priceMismatch.length ? { level: "error", message: `${priceMismatch.length} Position(en) weichen vom Vertragspreis ab.` } : { level: "ok", message: "Alle Einheitspreise entsprechen dem Vertrag (inkl. genehmigter Nachträge)." });
  // Mengen ≤ Vertragsmengen
  const over = items.filter((i) => Number(i.cumulativeQuantity) > Number(i.contractQuantity));
  checks.push(over.length ? { level: "warning", message: `${over.length} Position(en) mit Mehrmengen gegenüber dem Vertrag: ${over.map((o) => o.ordinal).join(", ")}.` } : { level: "ok", message: "Abgerechnete Mengen innerhalb der Vertragsmengen." });
  // Kumuliert ≤ aktuelle Auftragssumme
  if (contract && inv.cumulativeNetCents > contract.currentNetCents) checks.push({ level: "warning", message: "Kumulierte Abrechnung übersteigt die aktuelle Auftragssumme." });
  else checks.push({ level: "ok", message: "Kumulierte Abrechnung innerhalb der Auftragssumme." });
  // Abschlagsverrechnung
  const prev = await previousInvoice(inv.contractId, inv.id);
  const expectedPrev = prev ? prev.cumulativeNetCents - prev.retentionCents : 0;
  checks.push(inv.previousNetCents === expectedPrev ? { level: "ok", message: "Vorherige Abschlagsrechnungen korrekt verrechnet." } : { level: "error", message: "Verrechnung der Vorrechnungen stimmt nicht mit dem Bestand überein." });
  // Einbehalt
  if (contract && contract.retentionBp > 0) checks.push(inv.retentionCents > 0 || inv.cumulativeNetCents === 0 ? { level: "ok", message: `Sicherheitseinbehalt ${contract.retentionBp / 100} % berücksichtigt.` } : { level: "error", message: "Vertraglicher Sicherheitseinbehalt fehlt." });
  // Duplikate
  const dup = await db.select().from(schema.invoices).where(and(eq(schema.invoices.contractId, inv.contractId), inArray(schema.invoices.status, COUNTING), eq(schema.invoices.cumulativeNetCents, inv.cumulativeNetCents)));
  const dups = dup.filter((d) => d.id !== inv.id);
  checks.push(dups.length ? { level: "warning", message: `Mögliches Duplikat: gleiche kumulierte Summe wie Rechnung ${dups[0].number}.` } : { level: "ok", message: "Kein Duplikat gefunden." });
  if (inv.periodNetCents <= 0) checks.push({ level: "warning", message: "Rechnungsbetrag ist null oder negativ." });
  const w = await withholdingCheck(inv);
  if (w) checks.push({ level: w.level, message: w.message });
  return checks;
}

export async function submitInvoice(actor: Actor, invoiceId: string) {
  assertCan(actor, "invoice.create");
  const inv = await db.query.invoices.findFirst({ where: and(eq(schema.invoices.id, invoiceId), eq(schema.invoices.issuerOrgId, actor.orgId)) });
  if (!inv) throw notFound("Rechnung nicht gefunden.");
  if (inv.status !== "draft") throw invalid("Rechnung wurde bereits eingereicht.");
  if (!inv.servicePeriodStart || !inv.servicePeriodEnd) throw invalid("Bitte den Leistungszeitraum angeben (Pflichtangabe nach § 14 UStG).");
  if (inv.periodNetCents <= 0 && inv.type !== "correction") throw invalid("Der Rechnungsbetrag muss größer als null sein.");
  const issuer = await db.query.organizations.findFirst({ where: eq(schema.organizations.id, actor.orgId) });
  if (!issuer?.vatId && !issuer?.taxNumber) throw invalid("Bitte im Unternehmensprofil Steuernummer oder USt-IdNr. hinterlegen (Pflichtangabe).");
  const contract = await db.query.contracts.findFirst({ where: eq(schema.contracts.id, inv.contractId!) });
  const errors = (await invoiceChecks(invoiceId)).filter((c) => c.level === "error");
  if (errors.length) throw invalid(errors.map((e) => e.message).join(" "));
  await db.transaction(async (tx) => {
    const year = new Date().getFullYear();
    const n = await nextNumber(tx, actor.orgId, `invoice:${year}`);
    const number = `RE-${year}-${String(n).padStart(5, "0")}`;
    const issueDate = new Date().toISOString().slice(0, 10);
    const due = new Date(Date.now() + (contract?.paymentTermsDays ?? 30) * 86400000).toISOString().slice(0, 10);
    const items = await tx.select().from(schema.invoiceItems).where(eq(schema.invoiceItems.invoiceId, invoiceId)).orderBy(asc(schema.invoiceItems.sortOrder));
    const finalized = { ...inv, number, issueDate, dueDate: due, status: "submitted", issuer: { name: issuer.name, street: issuer.street, postalCode: issuer.postalCode, city: issuer.city, vatId: issuer.vatId, taxNumber: issuer.taxNumber, iban: issuer.iban, bic: issuer.bic }, items };
    await tx.update(schema.invoices).set({ number, issueDate, dueDate: due, status: "submitted", finalizedAt: new Date(), finalSnapshot: finalized, finalSha256: sha256(stableStringify(finalized)), updatedAt: new Date() }).where(eq(schema.invoices.id, invoiceId));
    if (inv.recipientOrgId) await tx.insert(schema.notifications).values({ organizationId: inv.recipientOrgId, kind: "invoice", title: `Neue Rechnung ${number}`, link: `/app/rechnungen/${invoiceId}` });
    await audit(tx, { orgId: actor.orgId, userId: actor.userId, action: "invoice.submitted", entity: "invoice", entityId: invoiceId, data: { number, grossCents: inv.grossCents } });
  });
}

const NEXT: Record<"technical" | "commercial" | "payment_release", { from: string; to: (typeof schema.invoiceStatus.enumValues)[number]; perm: "invoice.approve.technical" | "invoice.approve.commercial" | "invoice.release_payment" }> = {
  technical: { from: "submitted", to: "technically_approved", perm: "invoice.approve.technical" },
  commercial: { from: "technically_approved", to: "commercially_approved", perm: "invoice.approve.commercial" },
  payment_release: { from: "commercially_approved", to: "payment_released", perm: "invoice.release_payment" },
};

/** Mehrstufige Freigabe. Sachliche, kaufmännische Prüfung und Zahlungsfreigabe sind getrennte Status. */
export async function decideInvoice(actor: Actor, invoiceId: string, stage: keyof typeof NEXT, decision: "approved" | "rejected" | "returned", opts: { note?: string; approvedNetCents?: number } = {}) {
  const step = NEXT[stage];
  assertCan(actor, step.perm);
  const inv = await db.query.invoices.findFirst({ where: and(eq(schema.invoices.id, invoiceId), eq(schema.invoices.recipientOrgId, actor.orgId)) });
  if (!inv) throw notFound("Rechnung nicht gefunden.");
  if (inv.status !== step.from) throw invalid(`Dieser Prüfschritt ist im Status „${inv.status}“ nicht möglich.`);
  if (decision !== "approved" && !opts.note?.trim()) throw invalid("Bitte eine Begründung angeben.");
  // Vier-Augen-Prinzip: kaufmännische Prüfung/Zahlungsfreigabe nicht durch dieselbe Person wie die Vorstufe
  const prior = await db.select().from(schema.invoiceApprovals).where(and(eq(schema.invoiceApprovals.invoiceId, invoiceId), eq(schema.invoiceApprovals.decision, "approved")));
  if (stage === "payment_release" && prior.some((p) => p.stage === "commercial" && p.decidedById === actor.userId) && process.env.ALLOW_SAME_PERSON_RELEASE !== "1") {
    throw invalid("Vier-Augen-Prinzip: Die Zahlungsfreigabe muss durch eine andere Person als die kaufmännische Prüfung erfolgen.");
  }
  await db.transaction(async (tx) => {
    await tx.insert(schema.invoiceApprovals).values({ invoiceId, stage, decision, note: opts.note ?? null, approvedNetCents: opts.approvedNetCents ?? null, decidedById: actor.userId });
    const status = decision === "approved" ? step.to : decision === "rejected" ? "rejected" : "submitted";
    await tx.update(schema.invoices).set({ status, updatedAt: new Date() }).where(eq(schema.invoices.id, invoiceId));
    if (decision === "approved" && stage === "payment_release") {
      await tx.insert(schema.paymentRequests).values({ organizationId: actor.orgId, invoiceId, amountCents: inv.payableCents - inv.paidCents });
    }
    await tx.insert(schema.notifications).values({ organizationId: inv.issuerOrgId, kind: "invoice", title: `Rechnung ${inv.number}: ${decision === "approved" ? "Prüfschritt freigegeben" : decision === "rejected" ? "abgelehnt" : "zur Klärung zurückgegeben"}`, link: `/app/rechnungen/${invoiceId}` });
    await audit(tx, { orgId: actor.orgId, userId: actor.userId, action: `invoice.${stage}.${decision}`, entity: "invoice", entityId: invoiceId, data: { note: opts.note } });
  });
}

/** Manuelle Zahlungsbestätigung. Die Plattform löst keine Zahlungen aus und verwahrt keine Gelder. */
export async function recordPayment(actor: Actor, invoiceId: string, input: { amountCents: number; paidOn: string; reference?: string }) {
  assertCan(actor, "invoice.release_payment");
  const inv = await db.query.invoices.findFirst({ where: and(eq(schema.invoices.id, invoiceId), eq(schema.invoices.recipientOrgId, actor.orgId)) });
  if (!inv) throw notFound("Rechnung nicht gefunden.");
  if (!["payment_released", "partially_paid"].includes(inv.status)) throw invalid("Zahlungen können erst nach der Zahlungsfreigabe erfasst werden.");
  if (!Number.isSafeInteger(input.amountCents) || input.amountCents <= 0) throw invalid("Ungültiger Betrag.");
  if (inv.paidCents + input.amountCents > inv.payableCents) throw invalid("Der Betrag übersteigt den offenen Rechnungsbetrag.");
  await db.transaction(async (tx) => {
    await tx.insert(schema.payments).values({ invoiceId, amountCents: input.amountCents, paidOn: input.paidOn, reference: input.reference ?? inv.number, method: "sepa_transfer", confirmedById: actor.userId });
    const paid = inv.paidCents + input.amountCents;
    await tx.update(schema.invoices).set({ paidCents: paid, status: paid >= inv.payableCents ? "paid" : "partially_paid", updatedAt: new Date() }).where(eq(schema.invoices.id, invoiceId));
    await tx.update(schema.paymentRequests).set({ status: paid >= inv.payableCents ? "paid" : "released" }).where(eq(schema.paymentRequests.invoiceId, invoiceId));
    await tx.insert(schema.notifications).values({ organizationId: inv.issuerOrgId, kind: "payment", title: `Zahlungseingang gemeldet: ${inv.number}`, link: `/app/rechnungen/${invoiceId}` });
    await audit(tx, { orgId: actor.orgId, userId: actor.userId, action: "payment.recorded", entity: "invoice", entityId: invoiceId, data: input });
  });
}

/** Stornorechnung: neutralisiert eine eingereichte Rechnung, Original bleibt unverändert erhalten. */
export async function cancelInvoice(actor: Actor, invoiceId: string, reason: string) {
  assertCan(actor, "invoice.create");
  const inv = await db.query.invoices.findFirst({ where: and(eq(schema.invoices.id, invoiceId), eq(schema.invoices.issuerOrgId, actor.orgId)) });
  if (!inv) throw notFound();
  if (!LOCKED.includes(inv.status) || inv.status === "cancelled" || inv.paidCents > 0) throw invalid("Nur eingereichte, unbezahlte Rechnungen können storniert werden.");
  if (!reason.trim()) throw invalid("Bitte einen Stornogrund angeben.");
  await db.transaction(async (tx) => {
    const year = new Date().getFullYear();
    const n = await nextNumber(tx, actor.orgId, `invoice:${year}`);
    await tx.insert(schema.invoices).values({
      contractId: inv.contractId, issuerOrgId: inv.issuerOrgId, recipientOrgId: inv.recipientOrgId, type: "cancellation", sequenceNo: inv.sequenceNo,
      number: `RE-${year}-${String(n).padStart(5, "0")}`, status: "submitted", issueDate: new Date().toISOString().slice(0, 10),
      servicePeriodStart: inv.servicePeriodStart, servicePeriodEnd: inv.servicePeriodEnd, vatBp: inv.vatBp, reverseCharge13b: inv.reverseCharge13b,
      periodNetCents: -inv.periodNetCents, vatCents: -inv.vatCents, grossCents: -inv.grossCents, payableCents: 0, correctsInvoiceId: inv.id,
      calculation: { reason }, finalizedAt: new Date(),
    });
    await tx.update(schema.invoices).set({ status: "cancelled", updatedAt: new Date() }).where(eq(schema.invoices.id, invoiceId));
    await audit(tx, { orgId: actor.orgId, userId: actor.userId, action: "invoice.cancelled", entity: "invoice", entityId: invoiceId, data: { reason } });
  });
}

export async function loadInvoiceDetail(invoiceId: string) {
  const invoice = await db.query.invoices.findFirst({ where: eq(schema.invoices.id, invoiceId) });
  if (!invoice) throw notFound();
  const [items, approvals, payments, issuer, recipient, contract] = await Promise.all([
    db.select().from(schema.invoiceItems).where(eq(schema.invoiceItems.invoiceId, invoiceId)).orderBy(asc(schema.invoiceItems.sortOrder)),
    db.select({ a: schema.invoiceApprovals, user: schema.users.name }).from(schema.invoiceApprovals).innerJoin(schema.users, eq(schema.users.id, schema.invoiceApprovals.decidedById)).where(eq(schema.invoiceApprovals.invoiceId, invoiceId)).orderBy(asc(schema.invoiceApprovals.createdAt)),
    db.select().from(schema.payments).where(eq(schema.payments.invoiceId, invoiceId)).orderBy(asc(schema.payments.paidOn)),
    db.query.organizations.findFirst({ where: eq(schema.organizations.id, invoice.issuerOrgId) }),
    invoice.recipientOrgId ? db.query.organizations.findFirst({ where: eq(schema.organizations.id, invoice.recipientOrgId) }) : null,
    invoice.contractId ? db.query.contracts.findFirst({ where: eq(schema.contracts.id, invoice.contractId) }) : null,
  ]);
  return { invoice, items, approvals, payments, issuer: issuer!, recipient, contract };
}

export { COUNTING as COUNTING_INVOICE_STATUSES, notInArray };
