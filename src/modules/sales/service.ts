import { and, asc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { assertCan, type Actor } from "@/lib/actor";
import { invalid, notFound } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { nextNumber } from "@/lib/sequences";
import { MABV_DEFAULT, installments, prerequisiteGaps, requestAmount, validatePlan } from "./mabv";

export async function loadOwnProject(actor: Actor, projectId: string) {
  const p = await db.query.projects.findFirst({ where: and(eq(schema.projects.id, projectId), eq(schema.projects.organizationId, actor.orgId)) });
  if (!p) throw notFound("Projekt nicht gefunden.");
  return p;
}

async function loadOwnUnit(actor: Actor, unitId: string) {
  const u = await db.query.salesUnits.findFirst({ where: eq(schema.salesUnits.id, unitId) });
  if (!u) throw notFound("Einheit nicht gefunden.");
  const p = await loadOwnProject(actor, u.projectId);
  return { unit: u, project: p };
}

export async function salesOverview(actor: Actor, projectId: string) {
  const project = await loadOwnProject(actor, projectId);
  const units = await db.select().from(schema.salesUnits).where(eq(schema.salesUnits.projectId, projectId)).orderBy(asc(schema.salesUnits.sortOrder), asc(schema.salesUnits.label));
  const milestones = await db.select().from(schema.mabvMilestones).where(eq(schema.mabvMilestones.projectId, projectId)).orderBy(asc(schema.mabvMilestones.sortOrder));
  const requests = units.length ? await db.select().from(schema.buyerPaymentRequests).where(inArray(schema.buyerPaymentRequests.unitId, units.map((u) => u.id))).orderBy(asc(schema.buyerPaymentRequests.installmentNo), asc(schema.buyerPaymentRequests.number)) : [];
  const inst = installments(milestones);
  return { project, units, milestones, installments: inst, requests };
}

export async function createMabvPlan(actor: Actor, projectId: string) {
  assertCan(actor, "sales.manage");
  await loadOwnProject(actor, projectId);
  const existing = await db.select({ id: schema.mabvMilestones.id }).from(schema.mabvMilestones).where(eq(schema.mabvMilestones.projectId, projectId));
  if (existing.length) throw invalid("Für dieses Projekt besteht bereits ein MaBV-Plan.");
  await db.insert(schema.mabvMilestones).values(MABV_DEFAULT.map((m, i) => ({ projectId, ...m, sortOrder: i })));
  await audit(db, { orgId: actor.orgId, userId: actor.userId, action: "mabv.plan_created", entity: "project", entityId: projectId });
}

/** Bündelung der Bauabschnitte ändern – gesperrt, sobald Raten angefordert wurden. */
export async function updatePlanGrouping(actor: Actor, projectId: string, grouping: Record<string, number>) {
  assertCan(actor, "sales.manage");
  const ov = await salesOverview(actor, projectId);
  if (ov.requests.length) throw invalid("Die Ratenbündelung kann nach der ersten Zahlungsaufforderung nicht mehr geändert werden.");
  const next = ov.milestones.map((m) => ({ ...m, installmentNo: grouping[m.id] ?? m.installmentNo }));
  const errs = validatePlan(next);
  if (errs.length) throw invalid(errs.join(" "));
  for (const m of next) await db.update(schema.mabvMilestones).set({ installmentNo: m.installmentNo }).where(eq(schema.mabvMilestones.id, m.id));
}

export async function setMilestoneReached(actor: Actor, milestoneId: string, reachedOn: string | null, confirmedBy: string | null) {
  assertCan(actor, "sales.manage");
  const m = await db.query.mabvMilestones.findFirst({ where: eq(schema.mabvMilestones.id, milestoneId) });
  if (!m) throw notFound();
  await loadOwnProject(actor, m.projectId);
  if (reachedOn && reachedOn > new Date().toISOString().slice(0, 10)) throw invalid("Das Datum darf nicht in der Zukunft liegen.");
  if (!reachedOn) {
    const units = await db.select({ id: schema.salesUnits.id }).from(schema.salesUnits).where(eq(schema.salesUnits.projectId, m.projectId));
    const used = units.length ? await db.select({ id: schema.buyerPaymentRequests.id }).from(schema.buyerPaymentRequests)
      .where(and(inArray(schema.buyerPaymentRequests.unitId, units.map((u) => u.id)), eq(schema.buyerPaymentRequests.installmentNo, m.installmentNo))) : [];
    if (used.length) throw invalid("Für diese Rate wurden bereits Zahlungsaufforderungen erstellt.");
  }
  await db.update(schema.mabvMilestones).set({ reachedOn, confirmedBy }).where(eq(schema.mabvMilestones.id, milestoneId));
  await audit(db, { orgId: actor.orgId, userId: actor.userId, action: reachedOn ? "mabv.milestone_reached" : "mabv.milestone_reset", entity: "mabv_milestone", entityId: milestoneId, data: { code: m.code, reachedOn, confirmedBy } });
}

export async function setProjectPrerequisites(actor: Actor, projectId: string, v: { buildingPermitOn: string | null; encumbranceReleaseOn: string | null }) {
  assertCan(actor, "sales.manage");
  await loadOwnProject(actor, projectId);
  await db.update(schema.projects).set({ ...v, updatedAt: new Date() }).where(eq(schema.projects.id, projectId));
}

export type UnitInput = {
  label: string; unitType: string; floor: string | null; areaM2: string | null; rooms: string | null; listPriceCents: number | null;
  status: "available" | "reserved" | "sold"; buyerName: string | null; buyerEmail: string | null; buyerAddress: string | null; buyerIsConsumer: boolean;
  purchasePriceCents: number | null; contractSignedOn: string | null; notary: string | null; deedNo: string | null; priorityNoticeOn: string | null;
  consumerSecurity: "withhold" | "guarantee" | "none"; note: string | null;
};

export async function saveUnit(actor: Actor, projectId: string, unitId: string | null, input: UnitInput) {
  assertCan(actor, "sales.manage");
  await loadOwnProject(actor, projectId);
  if (input.status === "sold" && (!input.buyerName || !input.purchasePriceCents)) throw invalid("Für verkaufte Einheiten sind Käufer und Kaufpreis Pflicht.");
  if (unitId) {
    const { unit } = await loadOwnUnit(actor, unitId);
    if (unit.projectId !== projectId) throw notFound();
    const reqs = await db.select({ id: schema.buyerPaymentRequests.id }).from(schema.buyerPaymentRequests).where(eq(schema.buyerPaymentRequests.unitId, unitId));
    if (reqs.length && (input.purchasePriceCents !== unit.purchasePriceCents || input.buyerIsConsumer !== unit.buyerIsConsumer || input.consumerSecurity !== unit.consumerSecurity))
      throw invalid("Kaufpreis und Sicherheit können nach der ersten Zahlungsaufforderung nicht mehr geändert werden (Nachtrag zum Kaufvertrag erforderlich).");
    await db.update(schema.salesUnits).set(input).where(eq(schema.salesUnits.id, unitId));
    await audit(db, { orgId: actor.orgId, userId: actor.userId, action: "sales.unit_updated", entity: "sales_unit", entityId: unitId });
    return unitId;
  }
  const dup = await db.query.salesUnits.findFirst({ where: and(eq(schema.salesUnits.projectId, projectId), eq(schema.salesUnits.label, input.label)) });
  if (dup) throw invalid(`Die Bezeichnung „${input.label}“ ist in diesem Projekt bereits vergeben.`);
  const [u] = await db.insert(schema.salesUnits).values({ projectId, ...input }).returning();
  await audit(db, { orgId: actor.orgId, userId: actor.userId, action: "sales.unit_created", entity: "sales_unit", entityId: u.id });
  return u.id;
}

/**
 * Erstellt Zahlungsaufforderungen für eine erreichte Rate an alle verkauften Einheiten, deren Voraussetzungen
 * nach § 3 Abs. 1 MaBV erfüllt sind. Einheiten mit Lücken werden mit Grund übersprungen.
 */
export async function issueInstallment(actor: Actor, projectId: string, installmentNo: number, opts: { issuedOn: string; dueDays: number; unitIds?: string[] }) {
  assertCan(actor, "sales.manage");
  const ov = await salesOverview(actor, projectId);
  const inst = ov.installments.find((i) => i.no === installmentNo);
  if (!inst) throw invalid("Rate nicht gefunden.");
  if (!inst.reached) throw invalid(`Rate ${installmentNo} ist noch nicht fällig: nicht alle Bauabschnitte sind als erreicht bestätigt.`);
  const errs = validatePlan(ov.milestones);
  if (errs.length) throw invalid(errs.join(" "));
  const due = new Date(`${opts.issuedOn}T12:00:00`); due.setDate(due.getDate() + Math.max(0, Math.min(60, opts.dueDays)));
  const firstNo = ov.installments[0].no, lastNo = ov.installments.at(-1)!.no;
  const created: string[] = [];
  const skipped: { label: string; reason: string }[] = [];
  for (const u of ov.units.filter((x) => x.status === "sold" && (!opts.unitIds || opts.unitIds.includes(x.id)))) {
    if (ov.requests.some((r) => r.unitId === u.id && r.installmentNo === installmentNo)) { skipped.push({ label: u.label, reason: "bereits angefordert" }); continue; }
    const gaps = prerequisiteGaps(ov.project, u, opts.issuedOn);
    if (gaps.length) { skipped.push({ label: u.label, reason: gaps.join(", ") }); continue; }
    const amt = requestAmount({ priceCents: u.purchasePriceCents!, inst, firstNo, lastNo, consumer: u.buyerIsConsumer, security: u.consumerSecurity as "withhold" | "guarantee" | "none" });
    const id = await db.transaction(async (tx) => {
      const n = await nextNumber(tx, actor.orgId, "buyer_request");
      const [r] = await tx.insert(schema.buyerPaymentRequests).values({
        unitId: u.id, installmentNo, number: `KR-${opts.issuedOn.slice(0, 4)}-${String(n).padStart(4, "0")}`, shareBp: inst.shareBp,
        grossCents: amt.grossCents, securityWithheldCents: amt.securityWithheldCents, amountCents: amt.amountCents,
        issuedOn: opts.issuedOn, dueOn: due.toISOString().slice(0, 10),
        milestones: inst.milestones.map((m) => ({ code: m.code, label: m.label, reachedOn: m.reachedOn! })), createdById: actor.userId,
      }).returning();
      await audit(tx, { orgId: actor.orgId, userId: actor.userId, action: "sales.payment_request_issued", entity: "buyer_payment_request", entityId: r.id, data: { unit: u.label, installmentNo, amountCents: amt.amountCents } });
      return r.id;
    });
    created.push(id);
  }
  return { created, skipped };
}

export async function recordBuyerPayment(actor: Actor, requestId: string, amountCents: number, paidOn: string) {
  assertCan(actor, "sales.manage");
  const r = await db.query.buyerPaymentRequests.findFirst({ where: eq(schema.buyerPaymentRequests.id, requestId) });
  if (!r) throw notFound();
  await loadOwnUnit(actor, r.unitId);
  if (r.status === "cancelled") throw invalid("Die Zahlungsaufforderung ist storniert.");
  if (amountCents <= 0) throw invalid("Bitte einen positiven Betrag angeben.");
  const paid = r.paidCents + amountCents;
  await db.update(schema.buyerPaymentRequests).set({ paidCents: paid, lastPaidOn: paidOn, status: paid >= r.amountCents ? "paid" : "partially_paid" }).where(eq(schema.buyerPaymentRequests.id, requestId));
  await audit(db, { orgId: actor.orgId, userId: actor.userId, action: "sales.payment_received", entity: "buyer_payment_request", entityId: requestId, data: { amountCents, paidOn } });
}

export async function cancelBuyerRequest(actor: Actor, requestId: string) {
  assertCan(actor, "sales.manage");
  const r = await db.query.buyerPaymentRequests.findFirst({ where: eq(schema.buyerPaymentRequests.id, requestId) });
  if (!r) throw notFound();
  await loadOwnUnit(actor, r.unitId);
  if (r.paidCents > 0) throw invalid("Bereits (teil-)bezahlte Aufforderungen können nicht storniert werden.");
  await db.delete(schema.buyerPaymentRequests).where(eq(schema.buyerPaymentRequests.id, requestId));
  await audit(db, { orgId: actor.orgId, userId: actor.userId, action: "sales.payment_request_cancelled", entity: "buyer_payment_request", entityId: requestId, data: { number: r.number } });
}

export async function loadBuyerRequestForPrint(actor: Actor, requestId: string) {
  const r = await db.query.buyerPaymentRequests.findFirst({ where: eq(schema.buyerPaymentRequests.id, requestId) });
  if (!r) throw notFound();
  const { unit, project } = await loadOwnUnit(actor, r.unitId);
  const org = await db.query.organizations.findFirst({ where: eq(schema.organizations.id, actor.orgId) });
  const all = await db.select().from(schema.buyerPaymentRequests).where(eq(schema.buyerPaymentRequests.unitId, unit.id)).orderBy(asc(schema.buyerPaymentRequests.installmentNo));
  return { request: r, unit, project, org: org!, history: all };
}
