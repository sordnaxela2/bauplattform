import Link from "next/link";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/authz";
import { can } from "@/lib/permissions";
import { Badge, DemoBadge, EmptyState, LinkButton, PageHeader, Panel, Stat } from "@/components/ui";
import { StatusBadge } from "@/components/status";
import { formatEUR } from "@/lib/money";
import { formatDate } from "@/lib/utils";
import { StepManage, StepCompare } from "@/components/illustrations";

export const metadata = { title: "Übersicht" };

export default async function Dashboard() {
  const u = await requireUser();
  const k = u.org.kind;
  if (k === "bank") return <Link href="/app/bank" className="text-brand">Zu den finanzierten Projekten →</Link>;
  const client = k === "client" || k === "both";
  const contractor = k === "contractor" || k === "both";

  const todo: { title: string; href: string; meta: string; tone: "brand" | "warn" | "info" }[] = [];
  let projects: (typeof schema.projects.$inferSelect & { tenders: number; budget: number })[] = [];
  let kpi = { openTenders: 0, bids: 0, contracts: 0, openInvoices: 0 };

  if (client) {
    const myInvoices = await db.select().from(schema.invoices).where(and(eq(schema.invoices.recipientOrgId, u.org.id), inArray(schema.invoices.status, ["submitted", "technically_approved", "commercially_approved", "payment_released", "partially_paid"])));
    for (const i of myInvoices) {
      const stage = i.status === "submitted" ? ["Sachlich prüfen", "invoice.approve.technical"] : i.status === "technically_approved" ? ["Kaufmännisch prüfen", "invoice.approve.commercial"] : i.status === "commercially_approved" ? ["Zahlung freigeben", "invoice.release_payment"] : ["Zahlungseingang bestätigen", "invoice.release_payment"];
      if (can(u.role, stage[1] as never)) todo.push({ title: `${stage[0]}: Rechnung ${i.number}`, href: `/app/rechnungen/${i.id}`, meta: formatEUR(i.grossCents), tone: "warn" });
    }
    const cos = await db.select({ co: schema.changeOrders, c: schema.contracts }).from(schema.changeOrders).innerJoin(schema.contracts, eq(schema.contracts.id, schema.changeOrders.contractId)).where(and(eq(schema.contracts.clientOrgId, u.org.id), eq(schema.changeOrders.status, "submitted")));
    if (can(u.role, "changeorder.decide")) for (const { co, c } of cos) todo.push({ title: `Nachtrag N${co.number} entscheiden: ${co.title}`, href: `/app/auftraege/${c.id}`, meta: formatEUR(co.netCents), tone: "info" });
    const tenders = await db.select({ t: schema.tenders, bids: sql<number>`(select count(*) from bids b where b.tender_id = ${schema.tenders.id} and b.status = 'submitted')` }).from(schema.tenders).where(eq(schema.tenders.organizationId, u.org.id));
    for (const { t, bids } of tenders) if (t.status === "published" && Number(bids) > 0) todo.push({ title: `${bids} Angebot(e) prüfen: ${t.title}`, href: `/app/ausschreibungen/${t.id}/preisspiegel`, meta: `Frist ${formatDate(t.bidDeadline)}`, tone: "brand" });
    const drafts = await db.select().from(schema.tenderDrafts).where(and(eq(schema.tenderDrafts.organizationId, u.org.id), eq(schema.tenderDrafts.status, "in_progress"))).orderBy(desc(schema.tenderDrafts.updatedAt)).limit(3);
    for (const d of drafts) todo.push({ title: `Entwurf fortsetzen: ${d.title ?? "Neuer Auftrag"}`, href: `/app/neu/${d.id}`, meta: `zuletzt ${formatDate(d.updatedAt)}`, tone: "info" });
    const ps = await db.select().from(schema.projects).where(eq(schema.projects.organizationId, u.org.id)).orderBy(desc(schema.projects.createdAt));
    projects = ps.map((p) => ({ ...p, tenders: tenders.filter((t) => t.t.projectId === p.id).length, budget: p.budgetCents ?? 0 }));
    kpi = { openTenders: tenders.filter((t) => t.t.status === "published").length, bids: tenders.reduce((a, t) => a + Number(t.bids), 0), contracts: (await db.select({ n: sql<number>`count(*)` }).from(schema.contracts).where(eq(schema.contracts.clientOrgId, u.org.id)))[0].n, openInvoices: myInvoices.length };
  }
  if (contractor) {
    const inv = await db.select({ i: schema.tenderInvitations, t: schema.tenders }).from(schema.tenderInvitations).innerJoin(schema.tenders, eq(schema.tenders.id, schema.tenderInvitations.tenderId)).where(and(eq(schema.tenderInvitations.contractorOrgId, u.org.id), inArray(schema.tenderInvitations.status, ["pending", "viewed", "accepted"]), eq(schema.tenders.status, "published")));
    for (const { i, t } of inv) todo.push({ title: `Einladung: ${t.title}`, href: `/app/angebote/${t.id}`, meta: `Frist ${formatDate(t.bidDeadline)}`, tone: "brand" });
    const cos = await db.select({ c: schema.contracts }).from(schema.contracts).where(eq(schema.contracts.contractorOrgId, u.org.id));
    for (const { c } of cos) todo.push({ title: `Auftrag ${c.number}: Abschlagsrechnung stellen`, href: `/app/auftraege/${c.id}`, meta: formatEUR(c.currentNetCents, { compact: true }), tone: "info" });
    const drafts = await db.select().from(schema.invoices).where(and(eq(schema.invoices.issuerOrgId, u.org.id), eq(schema.invoices.status, "draft")));
    for (const d of drafts) todo.push({ title: `Rechnungsentwurf fertigstellen`, href: `/app/rechnungen/${d.id}`, meta: formatEUR(d.grossCents), tone: "warn" });
  }

  return (
    <div>
      <div className="mb-6 flex items-center justify-between gap-6 overflow-hidden rounded-xl border border-border bg-[linear-gradient(110deg,var(--color-brand-soft),var(--color-surface)_70%)] px-6 py-6 md:px-8">
        <div className="min-w-0">
          <h1 className="text-[24px] font-semibold tracking-tight md:text-[28px]">Guten Tag, {u.name.split(" ")[0]}</h1>
          <p className="mt-1 text-[14px] text-ink-2">{u.org.name} · {todo.length ? `${todo.length} offene Aufgabe${todo.length === 1 ? "" : "n"}` : "Alles erledigt"}</p>
          <div className="mt-4 flex flex-wrap gap-2">{client ? <><LinkButton href="/app/neu">Auftrag erstellen</LinkButton><LinkButton href="/app/projekte" variant="secondary">Projekte</LinkButton></> : <><LinkButton href="/app/passend">Passende Aufträge</LinkButton><LinkButton href="/app/rechnungen?sicht=ausgang" variant="secondary">Rechnungen</LinkButton></>}</div>
        </div>
        {client ? <StepManage className="hidden h-24 w-24 shrink-0 sm:block" /> : <StepCompare className="hidden h-24 w-24 shrink-0 sm:block" />}
      </div>
      {client && (
        <div className="mb-6 grid grid-cols-2 gap-4 rounded-lg border border-border bg-surface p-4 md:grid-cols-4">
          <Stat label="Laufende Ausschreibungen" value={kpi.openTenders} /><Stat label="Eingegangene Angebote" value={kpi.bids} /><Stat label="Aufträge" value={kpi.contracts} /><Stat label="Rechnungen in Prüfung" value={kpi.openInvoices} tone={kpi.openInvoices ? "warn" : undefined} />
        </div>
      )}
      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <Panel title="Zu erledigen" padded={false}>
          {!todo.length ? <div className="p-4"><EmptyState title="Alles erledigt">Neue Aufgaben erscheinen hier automatisch.</EmptyState></div> : (
            <ul className="divide-y divide-border">{todo.slice(0, 14).map((t, i) => (
              <li key={i}><Link href={t.href} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-subtle"><span className="text-sm">{t.title}</span><Badge tone={t.tone}>{t.meta}</Badge></Link></li>
            ))}</ul>
          )}
        </Panel>
        {client && (
          <Panel title="Projekte" actions={<Link href="/app/projekte" className="text-sm text-brand">Alle</Link>} padded={false}>
            {!projects.length ? <div className="p-4"><EmptyState title="Noch keine Projekte" action={<LinkButton href="/app/neu" size="sm">Erstes Projekt anlegen</LinkButton>} /></div> : (
              <ul className="divide-y divide-border">{projects.slice(0, 6).map((p) => (
                <li key={p.id}><Link href={`/app/projekte/${p.id}`} className="block px-4 py-3 hover:bg-subtle"><div className="flex items-center gap-2 text-sm font-medium">{p.name}{p.isDemo && <DemoBadge />}</div><div className="text-xs text-ink-3">{p.city} · {p.tenders} Ausschreibung(en){p.budget ? ` · Budget ${formatEUR(p.budget, { compact: true })}` : ""}</div></Link></li>
              ))}</ul>
            )}
          </Panel>
        )}
        {contractor && !client && <ContractorSide orgId={u.org.id} />}
      </div>
    </div>
  );
}

async function ContractorSide({ orgId }: { orgId: string }) {
  const bids = await db.select({ b: schema.bids, t: schema.tenders }).from(schema.bids).innerJoin(schema.tenders, eq(schema.tenders.id, schema.bids.tenderId)).where(eq(schema.bids.contractorOrgId, orgId)).orderBy(desc(schema.bids.updatedAt)).limit(6);
  return (
    <Panel title="Meine Angebote" actions={<Link href="/app/angebote" className="text-sm text-brand">Alle</Link>} padded={false}>
      {!bids.length ? <div className="p-4"><EmptyState title="Noch keine Angebote" action={<LinkButton href="/app/passend" size="sm">Aufträge finden</LinkButton>} /></div> : (
        <ul className="divide-y divide-border">{bids.map(({ b, t }) => <li key={b.id}><Link href={`/app/angebote/${t.id}`} className="flex items-center justify-between gap-2 px-4 py-3 hover:bg-subtle"><span className="text-sm">{t.title}</span><span className="flex items-center gap-2"><span className="text-xs tabular text-ink-3">{formatEUR(b.netTotalCents, { compact: true })}</span><StatusBadge status={b.status} /></span></Link></li>)}</ul>
      )}
    </Panel>
  );
}
