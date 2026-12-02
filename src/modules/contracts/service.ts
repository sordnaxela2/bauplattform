import { and, asc, desc, eq, inArray, max, ne } from "drizzle-orm";
import { db, schema, type Tx } from "@/db";
import { assertCan, type Actor } from "@/lib/actor";
import { audit } from "@/lib/audit";
import { invalid, notFound } from "@/lib/errors";
import { lineTotal, normalizeQty, percentOf } from "@/lib/money";
import { nextNumber } from "@/lib/sequences";
import { sha256, stableStringify } from "@/lib/hash";

async function snapshotContract(tx: Tx, contractId: string, reason: string, userId: string | null) {
  const contract = await tx.query.contracts.findFirst({ where: eq(schema.contracts.id, contractId) });
  const items = await tx.select().from(schema.contractItems).where(eq(schema.contractItems.contractId, contractId)).orderBy(asc(schema.contractItems.sortOrder));
  const cos = await tx.select().from(schema.changeOrders).where(and(eq(schema.changeOrders.contractId, contractId), eq(schema.changeOrders.status, "approved")));
  const [{ m }] = await tx.select({ m: max(schema.contractVersions.version) }).from(schema.contractVersions).where(eq(schema.contractVersions.contractId, contractId));
  const snapshot = { contract, items, approvedChangeOrders: cos };
  await tx.insert(schema.contractVersions).values({
    contractId, version: (m ?? 0) + 1, reason, netTotalCents: contract!.currentNetCents, snapshot, sha256: sha256(stableStringify(snapshot)), createdById: userId,
  });
}

/** Vergabe: Angebot → Vertrag mit unveränderbarer Version 1. Übrige Bieter erhalten Absagen. */
export async function awardBid(actor: Actor, bidId: string, opts: { awardNote: string; reverseCharge13b?: boolean; vatBp?: number }) {
  assertCan(actor, "tender.award");
  if (!opts.awardNote?.trim()) throw invalid("Bitte einen Vergabevermerk (Begründung der Entscheidung) angeben.");
  const bid = await db.query.bids.findFirst({ where: eq(schema.bids.id, bidId) });
  if (!bid) throw notFound("Angebot nicht gefunden.");
  const tender = await db.query.tenders.findFirst({ where: and(eq(schema.tenders.id, bid.tenderId), eq(schema.tenders.organizationId, actor.orgId)) });
  if (!tender) throw notFound("Ausschreibung nicht gefunden.");
  if (tender.status === "awarded") throw invalid("Diese Ausschreibung wurde bereits vergeben.");
  if (bid.status !== "submitted") throw invalid("Nur abgegebene Angebote können beauftragt werden.");
  return db.transaction(async (tx) => {
    const boq = await tx.query.billOfQuantities.findFirst({ where: eq(schema.billOfQuantities.tenderId, tender.id) });
    const boqItems = await tx.select().from(schema.billOfQuantitiesItems).where(eq(schema.billOfQuantitiesItems.boqId, boq!.id)).orderBy(asc(schema.billOfQuantitiesItems.sortOrder));
    const prices = new Map((await tx.select().from(schema.bidItems).where(eq(schema.bidItems.bidId, bidId))).map((b) => [b.boqItemId, b.unitPriceCents]));
    // Nur normale Positionen mit Preis werden Vertragsbestandteil; Bedarfspositionen mit Preis als Menge 0 (Abruf über Nachtrag)
    const contractLines = boqItems.filter((i) => prices.get(i.id) != null).map((i, idx) => ({
      boqItemId: i.id, ordinal: i.ordinal, shortText: i.shortText, unit: i.unit,
      quantity: i.itemType === "normal" ? i.quantity : normalizeQty(0), unitPriceCents: prices.get(i.id)!, sortOrder: idx,
    }));
    const gross = contractLines.reduce((a, l) => a + lineTotal(l.quantity, l.unitPriceCents), 0);
    const net = gross - percentOf(gross, bid.discountBp);
    const n = await nextNumber(tx, actor.orgId, "contract");
    const [contract] = await tx.insert(schema.contracts).values({
      number: `V-${new Date().getFullYear()}-${String(n).padStart(4, "0")}`, tenderId: tender.id, projectId: tender.projectId,
      clientOrgId: actor.orgId, contractorOrgId: bid.contractorOrgId, bidId, contractType: tender.contractType,
      originalNetCents: net, currentNetCents: net, vatBp: opts.vatBp ?? 1900, reverseCharge13b: !!opts.reverseCharge13b,
      retentionBp: tender.retentionBp, discountBp: bid.discountBp, cashDiscountBp: bid.cashDiscountBp, cashDiscountDays: bid.cashDiscountDays,
      paymentTermsDays: tender.paymentTermsDays ?? 30, executionStart: bid.executionStart ?? tender.executionStart, executionEnd: bid.executionEnd ?? tender.executionEnd,
      awardNote: opts.awardNote.trim(), awardedById: actor.userId, isDemo: tender.isDemo,
    }).returning();
    await tx.insert(schema.contractItems).values(contractLines.map((l) => ({ ...l, contractId: contract.id })));
    await snapshotContract(tx, contract.id, "Beauftragung", actor.userId);
    await tx.update(schema.bids).set({ status: "awarded" }).where(eq(schema.bids.id, bidId));
    const losers = await tx.select({ bid: schema.bids, inv: schema.tenderInvitations }).from(schema.bids)
      .leftJoin(schema.tenderInvitations, eq(schema.tenderInvitations.id, schema.bids.invitationId))
      .where(and(eq(schema.bids.tenderId, tender.id), ne(schema.bids.id, bidId), eq(schema.bids.status, "submitted")));
    for (const l of losers) {
      await tx.update(schema.bids).set({ status: "rejected" }).where(eq(schema.bids.id, l.bid.id));
      await tx.insert(schema.notifications).values({ organizationId: l.bid.contractorOrgId, kind: "bid_rejected", title: `Absage: ${tender.title}`, link: "/handwerker/angebote" });
      if (l.inv) await tx.update(schema.tenderInvitations).set({ status: "rejected" }).where(eq(schema.tenderInvitations.id, l.inv.id));
    }
    if (bid.invitationId) await tx.update(schema.tenderInvitations).set({ status: "awarded" }).where(eq(schema.tenderInvitations.id, bid.invitationId));
    await tx.update(schema.tenders).set({ status: "awarded", updatedAt: new Date() }).where(eq(schema.tenders.id, tender.id));
    await tx.insert(schema.projectMembers).values({ projectId: tender.projectId, organizationId: bid.contractorOrgId, role: "contractor" }).onConflictDoNothing();
    await tx.insert(schema.notifications).values({ organizationId: bid.contractorOrgId, kind: "awarded", title: `Auftrag erhalten: ${tender.title}`, link: `/app/auftraege/${contract.id}` });
    const conv = await tx.insert(schema.conversations).values({ contractId: contract.id, projectId: tender.projectId, title: `Auftrag ${contract.number}` }).returning();
    void conv;
    await audit(tx, { orgId: actor.orgId, userId: actor.userId, action: "contract.awarded", entity: "contract", entityId: contract.id, data: { bidId, netCents: net } });
    return contract;
  });
}

// ------------------------------------------------------------------ Nachträge
export type ChangeOrderInput = {
  title: string; description: string; reason: string; affectedContractItemId?: string | null;
  unit: string; quantity: string; unitPriceCents: number; scheduleImpactDays?: number;
};

export async function createChangeOrder(actor: Actor, contractId: string, input: ChangeOrderInput) {
  assertCan(actor, "changeorder.create");
  const contract = await db.query.contracts.findFirst({ where: eq(schema.contracts.id, contractId) });
  if (!contract || (contract.contractorOrgId !== actor.orgId && contract.clientOrgId !== actor.orgId)) throw notFound("Auftrag nicht gefunden.");
  if (!input.title.trim() || !input.description.trim() || !input.reason.trim()) throw invalid("Titel, Beschreibung und Begründung sind erforderlich.");
  if (!/^\d+(\.\d+)?$/.test(input.quantity) || Number(input.quantity) <= 0) throw invalid("Bitte eine positive Menge angeben.");
  if (!Number.isSafeInteger(input.unitPriceCents) || input.unitPriceCents < 0) throw invalid("Ungültiger Einheitspreis.");
  if (input.affectedContractItemId) {
    const ci = await db.query.contractItems.findFirst({ where: and(eq(schema.contractItems.id, input.affectedContractItemId), eq(schema.contractItems.contractId, contractId)) });
    if (!ci) throw invalid("Betroffene Position gehört nicht zu diesem Auftrag.");
  }
  return db.transaction(async (tx) => {
    const [{ m }] = await tx.select({ m: max(schema.changeOrders.number) }).from(schema.changeOrders).where(eq(schema.changeOrders.contractId, contractId));
    const quantity = normalizeQty(input.quantity);
    const [co] = await tx.insert(schema.changeOrders).values({
      contractId, number: (m ?? 0) + 1, title: input.title.trim(), description: input.description.trim(), reason: input.reason.trim(),
      affectedContractItemId: input.affectedContractItemId || null, unit: input.unit, quantity, unitPriceCents: input.unitPriceCents,
      netCents: lineTotal(quantity, input.unitPriceCents), scheduleImpactDays: input.scheduleImpactDays ?? 0, status: "submitted", createdByOrgId: actor.orgId,
    }).returning();
    const other = actor.orgId === contract.clientOrgId ? contract.contractorOrgId : contract.clientOrgId;
    await tx.insert(schema.notifications).values({ organizationId: other, kind: "change_order", title: `Nachtrag N${co.number}: ${co.title}`, link: `/app/auftraege/${contractId}` });
    await audit(tx, { orgId: actor.orgId, userId: actor.userId, action: "change_order.submitted", entity: "change_order", entityId: co.id, data: { netCents: co.netCents } });
    return co;
  });
}

/** Nur genehmigte Nachträge erhöhen die Auftragssumme; erzeugt neue Vertragsposition und Vertragsversion. */
export async function decideChangeOrder(actor: Actor, changeOrderId: string, approve: boolean, note?: string) {
  assertCan(actor, "changeorder.decide");
  const co = await db.query.changeOrders.findFirst({ where: eq(schema.changeOrders.id, changeOrderId) });
  if (!co) throw notFound("Nachtrag nicht gefunden.");
  const contract = await db.query.contracts.findFirst({ where: and(eq(schema.contracts.id, co.contractId), eq(schema.contracts.clientOrgId, actor.orgId)) });
  if (!contract) throw notFound("Nachtrag nicht gefunden.");
  if (co.status !== "submitted") throw invalid("Über diesen Nachtrag wurde bereits entschieden.");
  if (!approve && !note?.trim()) throw invalid("Bitte die Ablehnung begründen.");
  await db.transaction(async (tx) => {
    await tx.update(schema.changeOrders).set({ status: approve ? "approved" : "rejected", decidedById: actor.userId, decisionNote: note ?? null, decidedAt: new Date() }).where(eq(schema.changeOrders.id, co.id));
    if (approve) {
      const [{ m }] = await tx.select({ m: max(schema.contractItems.sortOrder) }).from(schema.contractItems).where(eq(schema.contractItems.contractId, contract.id));
      await tx.insert(schema.contractItems).values({ contractId: contract.id, changeOrderId: co.id, ordinal: `N${co.number}`, shortText: `Nachtrag N${co.number}: ${co.title}`, unit: co.unit, quantity: co.quantity, unitPriceCents: co.unitPriceCents, sortOrder: (m ?? 0) + 1 });
      await tx.update(schema.contracts).set({ currentNetCents: contract.currentNetCents + co.netCents }).where(eq(schema.contracts.id, contract.id));
      await snapshotContract(tx, contract.id, `Nachtrag N${co.number} genehmigt`, actor.userId);
    }
    await tx.insert(schema.notifications).values({ organizationId: contract.contractorOrgId, kind: "change_order", title: `Nachtrag N${co.number} ${approve ? "genehmigt" : "abgelehnt"}`, link: `/app/auftraege/${contract.id}` });
    await audit(tx, { orgId: actor.orgId, userId: actor.userId, action: approve ? "change_order.approved" : "change_order.rejected", entity: "change_order", entityId: co.id });
  });
}

export async function loadContractDetail(contractId: string) {
  const contract = await db.query.contracts.findFirst({ where: eq(schema.contracts.id, contractId) });
  if (!contract) throw notFound();
  const [items, changeOrders, versions, invoices, client, contractor, project, tender] = await Promise.all([
    db.select().from(schema.contractItems).where(eq(schema.contractItems.contractId, contractId)).orderBy(asc(schema.contractItems.sortOrder)),
    db.select().from(schema.changeOrders).where(eq(schema.changeOrders.contractId, contractId)).orderBy(asc(schema.changeOrders.number)),
    db.select({ id: schema.contractVersions.id, version: schema.contractVersions.version, reason: schema.contractVersions.reason, netTotalCents: schema.contractVersions.netTotalCents, sha256: schema.contractVersions.sha256, createdAt: schema.contractVersions.createdAt })
      .from(schema.contractVersions).where(eq(schema.contractVersions.contractId, contractId)).orderBy(desc(schema.contractVersions.version)),
    db.select().from(schema.invoices).where(eq(schema.invoices.contractId, contractId)).orderBy(asc(schema.invoices.createdAt)),
    db.query.organizations.findFirst({ where: eq(schema.organizations.id, contract.clientOrgId) }),
    db.query.organizations.findFirst({ where: eq(schema.organizations.id, contract.contractorOrgId) }),
    db.query.projects.findFirst({ where: eq(schema.projects.id, contract.projectId) }),
    db.query.tenders.findFirst({ where: eq(schema.tenders.id, contract.tenderId) }),
  ]);
  return { contract, items, changeOrders, versions, invoices, client: client!, contractor: contractor!, project: project!, tender: tender! };
}

export async function contractIdsForProject(projectId: string) {
  return (await db.select({ id: schema.contracts.id }).from(schema.contracts).where(eq(schema.contracts.projectId, projectId))).map((r) => r.id);
}
export { inArray };
