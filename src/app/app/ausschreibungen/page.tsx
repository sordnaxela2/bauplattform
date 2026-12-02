import Link from "next/link";
import { desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/authz";
import { Alert, DemoBadge, EmptyState, LinkButton, PageHeader } from "@/components/ui";
import { StatusBadge } from "@/components/status";
import { formatEUR } from "@/lib/money";
import { formatDate, daysUntil } from "@/lib/utils";

export const metadata = { title: "Ausschreibungen" };

export default async function Tenders({ searchParams }: { searchParams: Promise<{ neu?: string; status?: string }> }) {
  const u = await requireUser();
  const sp = await searchParams;
  const rows = await db.select({
    t: schema.tenders, project: schema.projects.name, trade: schema.trades.name,
    bids: sql<number>`(select count(*) from bids b where b.tender_id = ${schema.tenders.id} and b.status in ('submitted','awarded','rejected'))`,
    invites: sql<number>`(select count(*) from tender_invitations i where i.tender_id = ${schema.tenders.id})`,
  }).from(schema.tenders).innerJoin(schema.projects, eq(schema.projects.id, schema.tenders.projectId)).innerJoin(schema.trades, eq(schema.trades.id, schema.tenders.tradeId))
    .where(eq(schema.tenders.organizationId, u.org.id)).orderBy(desc(schema.tenders.createdAt));
  const list = sp.status ? rows.filter((r) => r.t.status === sp.status) : rows;
  const filters = [["", "Alle"], ["draft", "Entwürfe"], ["published", "Laufend"], ["bidding_closed", "Frist beendet"], ["awarded", "Vergeben"]];
  return (
    <div>
      <PageHeader title="Ausschreibungen" subtitle={`${rows.length} Ausschreibungen`} actions={<LinkButton href="/app/neu">Auftrag erstellen</LinkButton>} />
      {sp.neu && <div className="mb-4"><Alert tone="ok" title="Ausschreibungen erstellt">Ihre Ausschreibungen wurden angelegt. Einladungen per E-Mail liegen im Postausgang (in dieser Umgebung wird nichts versendet).</Alert></div>}
      <div className="mb-3 flex flex-wrap gap-1">{filters.map(([k, l]) => <Link key={k} href={k ? `?status=${k}` : "?"} className={`rounded-full border px-3 py-1 text-[13px] transition-colors ${(sp.status ?? "") === k ? "border-ink bg-ink text-white" : "border-border bg-surface text-ink-2 hover:text-ink"}`}>{l}</Link>)}</div>
      {!list.length ? <EmptyState title="Keine Ausschreibungen" action={<LinkButton href="/app/neu">Erste Ausschreibung erstellen</LinkButton>} /> : (
        <div className="overflow-x-auto rounded-lg border border-border bg-surface shadow-card">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="border-b border-border bg-surface text-left text-xs text-ink-3"><tr><th className="px-3 py-2">Nr.</th><th className="px-3 py-2">Ausschreibung</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Frist</th><th className="px-3 py-2 text-right">Einladungen</th><th className="px-3 py-2 text-right">Angebote</th><th className="px-3 py-2 text-right">Volumen (Schätzung)</th></tr></thead>
            <tbody className="divide-y divide-border">
              {list.map(({ t, project, trade, bids, invites }) => { const d = daysUntil(t.bidDeadline); return (
                <tr key={t.id} className="hover:bg-bg">
                  <td className="px-3 py-2 font-mono text-xs">{t.number}</td>
                  <td className="px-3 py-2"><Link href={`/app/ausschreibungen/${t.id}`} className="font-medium text-brand hover:underline">{t.title}</Link><span className="block text-xs text-ink-3">{trade} · {project} {t.isDemo && <DemoBadge />}</span></td>
                  <td className="px-3 py-2"><StatusBadge status={t.status} /></td>
                  <td className="px-3 py-2">{formatDate(t.bidDeadline)}{t.status === "published" && d != null && <span className={`block text-xs ${d < 3 ? "text-bad" : "text-ink-3"}`}>{d >= 0 ? `noch ${d} Tage` : "abgelaufen"}</span>}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{invites}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{Number(bids) > 0 ? <Link className="text-brand hover:underline" href={`/app/ausschreibungen/${t.id}/preisspiegel`}>{bids}</Link> : 0}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatEUR(t.estimatedVolumeCents)}</td>
                </tr>
              ); })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
