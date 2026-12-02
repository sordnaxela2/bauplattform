import Link from "next/link";
import { desc, eq, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/authz";
import { PageHeader, EmptyState, DemoBadge } from "@/components/ui";
import { StatusBadge } from "@/components/status";
import { formatEUR } from "@/lib/money";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Aufträge" };

export default async function Contracts({ searchParams }: { searchParams: Promise<{ sicht?: string }> }) {
  const u = await requireUser();
  const sp = await searchParams;
  const client = alias(schema.organizations, "client");
  const contractor = alias(schema.organizations, "contractor");
  const rows = await db.select({ c: schema.contracts, project: schema.projects.name, title: schema.tenders.title, client: client.name, contractor: contractor.name,
    invoiced: sql<number>`coalesce((select sum(i.cumulative_net_cents) filter (where true) from invoices i where i.contract_id = ${schema.contracts.id} and i.status in ('submitted','technically_approved','commercially_approved','payment_released','partially_paid','paid') and i.type <> 'cancellation' and i.sequence_no = (select max(i2.sequence_no) from invoices i2 where i2.contract_id = i.contract_id and i2.status in ('submitted','technically_approved','commercially_approved','payment_released','partially_paid','paid') and i2.type <> 'cancellation')), 0)`,
    openCos: sql<number>`(select count(*) from change_orders co where co.contract_id = ${schema.contracts.id} and co.status = 'submitted')` })
    .from(schema.contracts).innerJoin(schema.projects, eq(schema.projects.id, schema.contracts.projectId)).innerJoin(schema.tenders, eq(schema.tenders.id, schema.contracts.tenderId))
    .innerJoin(client, eq(client.id, schema.contracts.clientOrgId)).innerJoin(contractor, eq(contractor.id, schema.contracts.contractorOrgId))
    .where(sp.sicht === "ausfuehrung" ? eq(schema.contracts.contractorOrgId, u.org.id) : sp.sicht === "vergeben" ? eq(schema.contracts.clientOrgId, u.org.id) : or(eq(schema.contracts.clientOrgId, u.org.id), eq(schema.contracts.contractorOrgId, u.org.id)))
    .orderBy(desc(schema.contracts.awardedAt));
  return (
    <div>
      <PageHeader title={sp.sicht === "ausfuehrung" ? "Meine Aufträge" : "Aufträge & Nachträge"} subtitle={`${rows.length} Aufträge`} />
      {!rows.length ? <EmptyState title="Noch keine Aufträge">Aufträge entstehen durch Vergabe im Preisspiegel.</EmptyState> : (
        <div className="overflow-x-auto rounded-lg border border-border bg-surface shadow-card">
          <table className="w-full min-w-[860px] text-sm">
            <thead className="border-b border-border bg-surface text-left text-xs text-ink-3"><tr><th className="px-3 py-2">Nr.</th><th className="px-3 py-2">Auftrag</th><th className="px-3 py-2">{sp.sicht === "ausfuehrung" ? "Auftraggeber" : "Auftragnehmer"}</th><th className="px-3 py-2">Status</th><th className="px-3 py-2 text-right">Ursprünglich</th><th className="px-3 py-2 text-right">Aktuell</th><th className="px-3 py-2 text-right">Abgerechnet</th></tr></thead>
            <tbody className="divide-y divide-border">
              {rows.map(({ c, project, title, client, contractor, invoiced, openCos }) => (
                <tr key={c.id}>
                  <td className="px-3 py-2 font-mono text-xs">{c.number}</td>
                  <td className="px-3 py-2"><Link className="font-medium text-brand hover:underline" href={`/app/auftraege/${c.id}`}>{title}</Link> {c.isDemo && <DemoBadge />}<span className="block text-xs text-ink-3">{project} · beauftragt {formatDate(c.awardedAt)}{Number(openCos) ? ` · ${openCos} offene Nachträge` : ""}</span></td>
                  <td className="px-3 py-2">{c.clientOrgId === u.org.id ? contractor : client}</td>
                  <td className="px-3 py-2"><StatusBadge status={c.status} /></td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatEUR(c.originalNetCents)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatEUR(c.currentNetCents)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatEUR(Number(invoiced))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
