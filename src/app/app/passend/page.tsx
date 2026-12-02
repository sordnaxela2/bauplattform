import Link from "next/link";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/authz";
import { searchMarketplace } from "@/modules/tenders/marketplace";
import { haversineKm } from "@/modules/matching/score";
import { PageHeader, Alert, LinkButton } from "@/components/ui";
import { TenderTable } from "@/components/TenderTable";

export const metadata = { title: "Passende Bauaufträge" };

export default async function Matching() {
  const u = await requireUser();
  const org = await db.query.organizations.findFirst({ where: eq(schema.organizations.id, u.org.id) });
  const myTrades = await db.select({ id: schema.organizationTrades.tradeId }).from(schema.organizationTrades).where(eq(schema.organizationTrades.organizationId, u.org.id));
  const allTrades = await db.select({ id: schema.trades.id, parentId: schema.trades.parentId, key: schema.trades.key }).from(schema.trades);
  const mine = new Set(myTrades.map((t) => t.id));
  const tradeOk = (key: string) => { const t = allTrades.find((x) => x.key === key); return !!t && (mine.has(t.id) || (!!t.parentId && mine.has(t.parentId)) || allTrades.some((c) => c.parentId === t.id && mine.has(c.id))); };
  const all = await searchMarketplace({});
  const radius = org?.serviceRadiusKm ?? 100;
  const rows = all.filter((r) => r.t.organizationId !== u.org.id && tradeOk(r.tradeKey)).map((r) => ({ ...r, dist: org?.lat && org.lng && r.lat && r.lng ? Math.round(haversineKm({ lat: Number(org.lat), lng: Number(org.lng) }, { lat: Number(r.lat), lng: Number(r.lng) })) : null }))
    .filter((r) => r.dist == null || r.dist <= radius);
  return (
    <div>
      <PageHeader title="Passende Bauaufträge" subtitle={`Öffentliche Ausschreibungen in Ihren Gewerken im Umkreis von ${radius} km`} actions={<LinkButton href="/auftraege" variant="secondary">Alle Aufträge durchsuchen</LinkButton>} />
      {!mine.size && <div className="mb-4"><Alert tone="warn">Sie haben noch keine Gewerke im <Link href="/app/profil" className="underline">Unternehmensprofil</Link> hinterlegt.</Alert></div>}
      <TenderTable empty="Aktuell keine passenden Ausschreibungen. Erweitern Sie ggf. Gewerke oder Einsatzradius im Profil."
        rows={rows.map((r) => ({ id: r.t.id, title: r.t.title, trade: r.trade, city: r.city, postalCode: r.postalCode, deadline: r.t.bidDeadline, volumeCents: r.t.estimatedVolumeCents, showBudget: r.t.showBudget, isDemo: r.t.isDemo, distanceKm: r.dist,
          action: <LinkButton size="sm" href={`/app/angebote/${r.t.id}`}>Angebot erstellen</LinkButton> }))} />
    </div>
  );
}
