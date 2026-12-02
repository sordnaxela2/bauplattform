import Link from "next/link";
import { and, asc, eq, ilike, inArray, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { Badge, DemoBadge, EmptyState, Input, Select, buttonClass } from "@/components/ui";

export const metadata = { title: "Handwerker finden" };
export const dynamic = "force-dynamic";

export default async function Directory({ searchParams }: { searchParams: Promise<{ trade?: string; q?: string }> }) {
  const f = await searchParams;
  const trades = await db.select().from(schema.trades).where(and(isNull(schema.trades.parentId), eq(schema.trades.active, true))).orderBy(asc(schema.trades.name));
  const conds = [inArray(schema.organizations.kind, ["contractor", "both"])];
  if (f.q) conds.push(ilike(schema.organizations.name, `%${f.q}%`));
  let orgs = await db.select().from(schema.organizations).where(and(...conds)).orderBy(asc(schema.organizations.name));
  const ot = await db.select({ orgId: schema.organizationTrades.organizationId, name: schema.trades.name, key: schema.trades.key }).from(schema.organizationTrades).innerJoin(schema.trades, eq(schema.trades.id, schema.organizationTrades.tradeId));
  if (f.trade) orgs = orgs.filter((o) => ot.some((x) => x.orgId === o.id && x.key === f.trade));
  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="text-[22px] font-semibold tracking-tight">Handwerker finden</h1>
      <form className="mt-4 flex flex-wrap gap-2" method="get">
        <Input name="q" placeholder="Firmenname" defaultValue={f.q} className="max-w-xs" />
        <Select name="trade" defaultValue={f.trade ?? ""} className="max-w-xs"><option value="">Alle Gewerke</option>{trades.filter((t) => t.key !== "_generic").map((t) => <option key={t.id} value={t.key}>{t.name}</option>)}</Select>
        <button className={buttonClass("primary", "md")}>Suchen</button>
      </form>
      {!orgs.length ? <div className="mt-6"><EmptyState title="Keine Unternehmen gefunden" /></div> : (
        <ul className="mt-6 grid gap-3 md:grid-cols-2">
          {orgs.map((o) => (
            <li key={o.id}><Link href={`/unternehmen/${o.slug}`} className="block rounded-lg border border-border bg-surface p-4 hover:border-border-strong">
              <div className="flex items-start justify-between gap-2"><div className="font-medium">{o.name}</div><div className="flex gap-1">{o.verification === "verified" && <Badge tone="ok">Verifiziert</Badge>}{o.isDemo && <DemoBadge />}</div></div>
              <div className="mt-1 text-sm text-ink-2">{o.city}{o.serviceRadiusKm ? ` · Einsatz bis ${o.serviceRadiusKm} km` : ""}{o.employeeCount ? ` · ${o.employeeCount} Mitarbeitende` : ""}</div>
              <div className="mt-2 flex flex-wrap gap-1">{ot.filter((x) => x.orgId === o.id).map((x) => <Badge key={x.key}>{x.name}</Badge>)}</div>
            </Link></li>
          ))}
        </ul>
      )}
    </div>
  );
}
