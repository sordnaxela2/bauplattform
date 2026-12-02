import { notFound } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import Link from "next/link";
import { Badge, DemoBadge, KeyValue, Panel, buttonClass } from "@/components/ui";
import { formatEUR } from "@/lib/money";
import { ORG_KIND } from "@/lib/labels";

export const dynamic = "force-dynamic";

export default async function CompanyProfile({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const o = await db.query.organizations.findFirst({ where: eq(schema.organizations.slug, slug) });
  if (!o || o.kind === "platform") notFound();
  const trades = await db.select({ name: schema.trades.name }).from(schema.organizationTrades).innerJoin(schema.trades, eq(schema.trades.id, schema.organizationTrades.tradeId)).where(eq(schema.organizationTrades.organizationId, o.id));
  const certs = await db.select().from(schema.certifications).where(eq(schema.certifications.organizationId, o.id));
  const refs = await db.select().from(schema.referenceProjects).where(eq(schema.referenceProjects.organizationId, o.id));
  const [{ done }] = await db.select({ done: sql<number>`count(*)` }).from(schema.contracts).where(eq(schema.contracts.contractorOrgId, o.id));
  const reviews = await db.select().from(schema.reviews).where(eq(schema.reviews.revieweeOrgId, o.id));
  const avg = reviews.length ? (reviews.reduce((a, r) => a + r.rating, 0) / reviews.length).toFixed(1) : null;
  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="flex flex-wrap items-center gap-2"><h1 className="text-2xl font-semibold">{o.name}</h1>{o.verification === "verified" && <Badge tone="ok">Verifiziert</Badge>}{o.isDemo && <DemoBadge />}</div>
      <p className="mt-1 text-sm text-ink-2">{ORG_KIND[o.kind]} · {o.legalForm} · {o.postalCode} {o.city}</p>
      {(o.kind === "contractor" || o.kind === "both") && <Link href={`/auftrag-erstellen?betrieb=${o.slug}`} className={buttonClass("primary", "md", "mt-4")}>Diesen Betrieb direkt anfragen</Link>}
      <div className="mt-6 grid gap-6 md:grid-cols-[1fr_300px]">
        <div className="space-y-6">
          {o.description && <Panel title="Über uns"><p className="text-sm">{o.description}</p></Panel>}
          <Panel title="Gewerke"><div className="flex flex-wrap gap-1">{trades.map((t) => <Badge key={t.name}>{t.name}</Badge>)}{!trades.length && <span className="text-sm text-ink-3">Keine Angaben</span>}</div></Panel>
          <Panel title="Referenzprojekte">{refs.length ? <ul className="divide-y divide-border text-sm">{refs.map((r) => <li key={r.id} className="flex justify-between py-2"><span>{r.title} <span className="text-ink-3">· {r.city} · {r.year}</span></span><span className="tabular">{formatEUR(r.volumeCents, { compact: true })}</span></li>)}</ul> : <p className="text-sm text-ink-3">Keine Referenzen hinterlegt.</p>}</Panel>
        </div>
        <aside className="space-y-4">
          <Panel><KeyValue items={[["Mitarbeitende", o.employeeCount], ["Einsatzgebiet", o.serviceRadiusKm ? `${o.serviceRadiusKm} km um ${o.city}` : null], ["Auftragsgrößen", o.minOrderCents || o.maxOrderCents ? `${formatEUR(o.minOrderCents, { compact: true })} – ${formatEUR(o.maxOrderCents, { compact: true })}` : null], ["Verfügbar ab", o.availableFrom], ["Plattform-Aufträge", done], ["Bewertung", avg ? `${avg} / 5 (${reviews.length})` : "Noch keine"]]} /></Panel>
          <Panel title="Nachweise">{certs.length ? <ul className="space-y-1 text-sm">{certs.map((c) => <li key={c.id} className="flex items-center justify-between gap-2"><span>{c.title}</span>{c.verified ? <Badge tone="ok">geprüft</Badge> : <Badge>ungeprüft</Badge>}</li>)}</ul> : <p className="text-sm text-ink-3">Keine Nachweise.</p>}</Panel>
        </aside>
      </div>
    </div>
  );
}
