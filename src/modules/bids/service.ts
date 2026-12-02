import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { db, schema } from "@/db";
import { assertCan, type Actor } from "@/lib/actor";
import { audit } from "@/lib/audit";
import { invalid, notFound } from "@/lib/errors";
import { bidNetTotal } from "./comparison";
import { canViewTenderDetails } from "@/modules/tenders/access";

async function boqOfTender(tenderId: string) {
  const boq = await db.query.billOfQuantities.findFirst({ where: eq(schema.billOfQuantities.tenderId, tenderId) });
  if (!boq) throw notFound("Kein Leistungsverzeichnis zur Ausschreibung.");
  const items = await db.select().from(schema.billOfQuantitiesItems).where(eq(schema.billOfQuantitiesItems.boqId, boq.id)).orderBy(asc(schema.billOfQuantitiesItems.sortOrder));
  return { boq, items };
}

export async function getOrCreateBid(actor: Actor, tenderId: string) {
  assertCan(actor, "bid.manage");
  const tender = await db.query.tenders.findFirst({ where: eq(schema.tenders.id, tenderId) });
  if (!tender || !(await canViewTenderDetails(actor.orgId, tender))) throw notFound("Ausschreibung nicht gefunden.");
  if (tender.organizationId === actor.orgId) throw invalid("Auf eigene Ausschreibungen kann kein Angebot abgegeben werden.");
  const existing = await db.query.bids.findFirst({ where: and(eq(schema.bids.tenderId, tenderId), eq(schema.bids.contractorOrgId, actor.orgId), eq(schema.bids.isAlternative, false)) });
  if (existing) return existing;
  if (tender.status !== "published") throw invalid("Die Angebotsphase ist beendet.");
  const inv = await db.query.tenderInvitations.findFirst({ where: and(eq(schema.tenderInvitations.tenderId, tenderId), eq(schema.tenderInvitations.contractorOrgId, actor.orgId)) });
  const [bid] = await db.insert(schema.bids).values({ tenderId, contractorOrgId: actor.orgId, invitationId: inv?.id ?? null }).returning();
  if (inv && inv.status !== "bid_submitted") await db.update(schema.tenderInvitations).set({ status: "accepted" }).where(eq(schema.tenderInvitations.id, inv.id));
  return bid;
}

export type BidPatch = {
  prices?: Record<string, number | null>; discountBp?: number; cashDiscountBp?: number; cashDiscountDays?: number | null;
  validUntil?: string | null; executionStart?: string | null; executionEnd?: string | null; notes?: string | null; deviations?: string | null;
};

export async function saveBid(actor: Actor, bidId: string, patch: BidPatch) {
  assertCan(actor, "bid.manage");
  const bid = await db.query.bids.findFirst({ where: and(eq(schema.bids.id, bidId), eq(schema.bids.contractorOrgId, actor.orgId)) });
  if (!bid) throw notFound("Angebot nicht gefunden.");
  const tender = await db.query.tenders.findFirst({ where: eq(schema.tenders.id, bid.tenderId) });
  if (tender?.status !== "published") throw invalid("Die Angebotsphase ist beendet. Änderungen sind nicht mehr möglich.");
  if (bid.status === "awarded" || bid.status === "rejected") throw invalid("Angebot ist abgeschlossen.");
  for (const k of ["discountBp", "cashDiscountBp"] as const) if (patch[k] != null && (patch[k]! < 0 || patch[k]! > 5000)) throw invalid("Nachlass/Skonto muss zwischen 0 und 50 % liegen.");
  const { items } = await boqOfTender(bid.tenderId);
  await db.transaction(async (tx) => {
    if (patch.prices) {
      const valid = new Set(items.map((i) => i.id));
      for (const [itemId, price] of Object.entries(patch.prices)) {
        if (!valid.has(itemId)) throw invalid("Unbekannte Position.");
        if (price != null && (!Number.isSafeInteger(price) || price < 0)) throw invalid("Ungültiger Einheitspreis.");
        await tx.insert(schema.bidItems).values({ bidId, boqItemId: itemId, unitPriceCents: price })
          .onConflictDoUpdate({ target: [schema.bidItems.bidId, schema.bidItems.boqItemId], set: { unitPriceCents: price } });
      }
    }
    const rows = await tx.select().from(schema.bidItems).where(eq(schema.bidItems.bidId, bidId));
    const prices = Object.fromEntries(rows.map((r) => [r.boqItemId, r.unitPriceCents]));
    const { prices: _p, ...rest } = patch;
    const discountBp = patch.discountBp ?? bid.discountBp;
    await tx.update(schema.bids).set({ ...rest, netTotalCents: bidNetTotal(items, prices, discountBp), updatedAt: new Date() }).where(eq(schema.bids.id, bidId));
  });
}

export async function submitBid(actor: Actor, bidId: string) {
  assertCan(actor, "bid.manage");
  const bid = await db.query.bids.findFirst({ where: and(eq(schema.bids.id, bidId), eq(schema.bids.contractorOrgId, actor.orgId)) });
  if (!bid) throw notFound("Angebot nicht gefunden.");
  const tender = await db.query.tenders.findFirst({ where: eq(schema.tenders.id, bid.tenderId) });
  if (tender?.status !== "published") throw invalid("Die Angebotsphase ist beendet.");
  if (tender.bidDeadline && tender.bidDeadline < new Date()) throw invalid("Die Angebotsfrist ist abgelaufen.");
  const { items } = await boqOfTender(bid.tenderId);
  const rows = await db.select().from(schema.bidItems).where(eq(schema.bidItems.bidId, bidId));
  const priced = rows.filter((r) => r.unitPriceCents != null).length;
  if (priced === 0) throw invalid("Bitte mindestens eine Position bepreisen.");
  await db.transaction(async (tx) => {
    const version = bid.status === "submitted" ? bid.version + 1 : bid.version;
    await tx.insert(schema.bidVersions).values({ bidId, version, snapshot: { bid: { ...bid, status: "submitted" }, items: rows, boqItemCount: items.length } }).onConflictDoNothing();
    await tx.update(schema.bids).set({ status: "submitted", version, submittedAt: new Date(), updatedAt: new Date() }).where(eq(schema.bids.id, bidId));
    if (bid.invitationId) await tx.update(schema.tenderInvitations).set({ status: "bid_submitted" }).where(eq(schema.tenderInvitations.id, bid.invitationId));
    await tx.insert(schema.notifications).values({ organizationId: tender.organizationId, kind: "bid_submitted", title: `Neues Angebot für ${tender.title}`, link: `/app/ausschreibungen/${tender.id}/preisspiegel` });
    await audit(tx, { orgId: actor.orgId, userId: actor.userId, action: "bid.submitted", entity: "bid", entityId: bidId, data: { version, netTotalCents: bid.netTotalCents } });
  });
  return { missing: items.filter((i) => i.itemType === "normal").length - priced };
}

export async function withdrawBid(actor: Actor, bidId: string) {
  const r = await db.update(schema.bids).set({ status: "withdrawn" }).where(and(eq(schema.bids.id, bidId), eq(schema.bids.contractorOrgId, actor.orgId), eq(schema.bids.status, "submitted"))).returning();
  if (!r.length) throw invalid("Nur abgegebene Angebote können zurückgezogen werden.");
}

/** Daten für den Preisspiegel (nur für den Auftraggeber). */
export async function loadComparisonData(actor: Actor, tenderId: string) {
  const tender = await db.query.tenders.findFirst({ where: and(eq(schema.tenders.id, tenderId), eq(schema.tenders.organizationId, actor.orgId)) });
  if (!tender) throw notFound("Ausschreibung nicht gefunden.");
  const { items } = await boqOfTender(tenderId);
  const bids = await db.select({ bid: schema.bids, org: schema.organizations }).from(schema.bids)
    .innerJoin(schema.organizations, eq(schema.organizations.id, schema.bids.contractorOrgId))
    .where(and(eq(schema.bids.tenderId, tenderId), inArray(schema.bids.status, ["submitted", "awarded", "rejected"])));
  const ids = bids.map((b) => b.bid.id);
  const bidItems = ids.length ? await db.select().from(schema.bidItems).where(inArray(schema.bidItems.bidId, ids)) : [];
  const versions = ids.length ? await db.select().from(schema.bidVersions).where(inArray(schema.bidVersions.bidId, ids)) : [];
  return { tender, items, bids, bidItems, versions };
}

export async function otherBidsFor(tenderId: string, exceptBidId: string) {
  return db.select().from(schema.bids).where(and(eq(schema.bids.tenderId, tenderId), ne(schema.bids.id, exceptBidId), eq(schema.bids.status, "submitted")));
}
