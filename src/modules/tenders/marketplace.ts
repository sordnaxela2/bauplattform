import { and, asc, desc, eq, gte, ilike, inArray, lte, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { centroidForPostalCode } from "@/db/catalog";
import { haversineKm } from "@/modules/matching/score";

export type MarketFilters = { q?: string; trade?: string; plz?: string; radius?: string; minVol?: string; maxVol?: string; kind?: string; property?: string; deadline?: string; sort?: string };

export async function searchMarketplace(f: MarketFilters) {
  const conds = [eq(schema.tenders.status, "published"), inArray(schema.tenders.visibility, ["public", "mixed"])];
  if (f.trade) {
    const t = await db.query.trades.findFirst({ where: eq(schema.trades.key, f.trade) });
    if (t) {
      const children = await db.select({ id: schema.trades.id }).from(schema.trades).where(eq(schema.trades.parentId, t.id));
      const ids = [t.id, ...children.map((c) => c.id)];
      // Paketausschreibungen erscheinen bei jeder enthaltenen Leistung
      conds.push(or(inArray(schema.tenders.tradeId, ids), sql`${schema.tenders.packageTradeIds} ?| ${sql.raw(`array[${ids.map((i) => `'${i.replace(/[^0-9a-f-]/g, "")}'`).join(",")}]`)}`)!);
    }
  }
  if (f.q) conds.push(or(ilike(schema.tenders.title, `%${f.q}%`), ilike(schema.tenders.description, `%${f.q}%`))!);
  if (f.minVol) conds.push(gte(schema.tenders.estimatedVolumeCents, Number(f.minVol) * 100));
  if (f.maxVol) conds.push(lte(schema.tenders.estimatedVolumeCents, Number(f.maxVol) * 100));
  if (f.kind) conds.push(eq(schema.projects.projectKind, f.kind));
  if (f.property) conds.push(eq(schema.projects.propertyType, f.property));
  if (f.deadline) conds.push(gte(schema.tenders.bidDeadline, new Date(Date.now() + Number(f.deadline) * 86400000)));
  conds.push(or(sql`${schema.tenders.bidDeadline} is null`, gte(schema.tenders.bidDeadline, new Date()))!);
  const order = f.sort === "deadline" ? asc(schema.tenders.bidDeadline) : f.sort === "volume" ? desc(schema.tenders.estimatedVolumeCents) : desc(schema.tenders.publishedAt);
  const rows = await db.select({
    t: schema.tenders, trade: schema.trades.name, tradeKey: schema.trades.key, city: schema.projects.city, postalCode: schema.projects.postalCode,
    projectKind: schema.projects.projectKind, propertyType: schema.projects.propertyType, lat: schema.projects.lat, lng: schema.projects.lng, client: schema.organizations.name,
    items: sql<number>`(select count(*) from boq_items bi join bill_of_quantities b on b.id = bi.boq_id where b.tender_id = ${schema.tenders.id})`,
  }).from(schema.tenders)
    .innerJoin(schema.trades, eq(schema.trades.id, schema.tenders.tradeId))
    .innerJoin(schema.projects, eq(schema.projects.id, schema.tenders.projectId))
    .innerJoin(schema.organizations, eq(schema.organizations.id, schema.tenders.organizationId))
    .where(and(...conds)).orderBy(order).limit(200);
  const origin = centroidForPostalCode(f.plz);
  const radius = Number(f.radius || 0);
  return rows.map((r) => ({ ...r, distanceKm: origin && r.lat && r.lng ? Math.round(haversineKm({ lat: origin[0], lng: origin[1] }, { lat: Number(r.lat), lng: Number(r.lng) })) : null }))
    .filter((r) => !origin || !radius || (r.distanceKm != null && r.distanceKm <= radius));
}
