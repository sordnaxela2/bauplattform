import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/authz";
import { PageHeader, EmptyState, LinkButton, DemoBadge } from "@/components/ui";
import { StatusBadge } from "@/components/status";
import { formatEUR } from "@/lib/money";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Meine Angebote" };

export default async function MyBids() {
  const u = await requireUser();
  const rows = await db.select({ b: schema.bids, t: schema.tenders, client: schema.organizations.name }).from(schema.bids).innerJoin(schema.tenders, eq(schema.tenders.id, schema.bids.tenderId))
    .innerJoin(schema.organizations, eq(schema.organizations.id, schema.tenders.organizationId)).where(eq(schema.bids.contractorOrgId, u.org.id)).orderBy(desc(schema.bids.updatedAt));
  const won = rows.filter((r) => r.b.status === "awarded").length, decided = rows.filter((r) => r.b.status === "awarded" || r.b.status === "rejected").length;
  return (
    <div>
      <PageHeader title="Meine Angebote" subtitle={decided ? `Erfolgsquote: ${Math.round((won / decided) * 100)} % (${won} von ${decided} entschiedenen Angeboten)` : `${rows.length} Angebote`} actions={<LinkButton href="/app/passend">Passende Aufträge</LinkButton>} />
      {!rows.length ? <EmptyState title="Noch keine Angebote" action={<LinkButton href="/app/passend">Aufträge finden</LinkButton>} /> : (
        <div className="overflow-x-auto rounded-lg border border-border bg-surface shadow-card">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="border-b border-border bg-surface text-left text-xs text-ink-3"><tr><th className="px-3 py-2">Ausschreibung</th><th className="px-3 py-2">Auftraggeber</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Frist</th><th className="px-3 py-2 text-right">Netto</th></tr></thead>
            <tbody className="divide-y divide-border">
              {rows.map(({ b, t, client }) => (
                <tr key={b.id}><td className="px-3 py-2"><Link className="font-medium text-brand hover:underline" href={`/app/angebote/${t.id}`}>{t.title}</Link> {t.isDemo && <DemoBadge />}</td><td className="px-3 py-2">{t.showClientName ? client : "–"}</td>
                  <td className="px-3 py-2"><StatusBadge status={b.status} />{b.status === "submitted" && <span className="ml-1 text-xs text-ink-3">V{b.version}</span>}</td><td className="px-3 py-2">{formatDate(t.bidDeadline)}</td><td className="px-3 py-2 text-right tabular-nums">{formatEUR(b.netTotalCents)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
