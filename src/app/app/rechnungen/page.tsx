import Link from "next/link";
import { desc, eq, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/authz";
import { PageHeader, EmptyState, DemoBadge } from "@/components/ui";
import { StatusBadge } from "@/components/status";
import { formatEUR } from "@/lib/money";
import { formatDate } from "@/lib/utils";
import { INVOICE_TYPES } from "@/lib/labels";

export const metadata = { title: "Rechnungen" };

export default async function Invoices({ searchParams }: { searchParams: Promise<{ sicht?: string; status?: string }> }) {
  const u = await requireUser();
  const sp = await searchParams;
  const issuer = alias(schema.organizations, "issuer");
  const recipient = alias(schema.organizations, "recipient");
  const where = sp.sicht === "eingang" ? eq(schema.invoices.recipientOrgId, u.org.id) : sp.sicht === "ausgang" ? eq(schema.invoices.issuerOrgId, u.org.id) : or(eq(schema.invoices.recipientOrgId, u.org.id), eq(schema.invoices.issuerOrgId, u.org.id));
  let rows = await db.select({ i: schema.invoices, issuer: issuer.name, recipient: recipient.name, contract: schema.contracts.number, project: schema.projects.name })
    .from(schema.invoices).innerJoin(issuer, eq(issuer.id, schema.invoices.issuerOrgId)).leftJoin(recipient, eq(recipient.id, schema.invoices.recipientOrgId))
    .leftJoin(schema.contracts, eq(schema.contracts.id, schema.invoices.contractId)).leftJoin(schema.projects, eq(schema.projects.id, schema.contracts.projectId))
    .where(where).orderBy(desc(schema.invoices.createdAt));
  if (sp.sicht === "eingang") rows = rows.filter((r) => r.i.status !== "draft");
  if (sp.status) rows = rows.filter((r) => r.i.status === sp.status);
  const open = rows.filter((r) => !["draft", "paid", "cancelled", "rejected"].includes(r.i.status) && r.i.type !== "cancellation");
  return (
    <div>
      <PageHeader title={sp.sicht === "eingang" ? "Rechnungseingang" : sp.sicht === "ausgang" ? "Rechnungen" : "Alle Rechnungen"} subtitle={`${rows.length} Rechnungen · offen ${formatEUR(open.reduce((a, r) => a + r.i.payableCents - r.i.paidCents, 0))}`} />
      {!rows.length ? <EmptyState title="Keine Rechnungen">{sp.sicht === "ausgang" ? "Abschlagsrechnungen erstellen Sie aus einem Auftrag heraus." : "Eingereichte Rechnungen Ihrer Auftragnehmer erscheinen hier."}</EmptyState> : (
        <div className="overflow-x-auto rounded-lg border border-border bg-surface shadow-card">
          <table className="w-full min-w-[880px] text-sm">
            <thead className="border-b border-border bg-surface text-left text-xs text-ink-3"><tr><th className="px-3 py-2">Nummer</th><th className="px-3 py-2">Art</th><th className="px-3 py-2">{sp.sicht === "ausgang" ? "Empfänger" : "Aussteller"}</th><th className="px-3 py-2">Projekt / Auftrag</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Fällig</th><th className="px-3 py-2 text-right">Brutto</th><th className="px-3 py-2 text-right">Auszahlung</th></tr></thead>
            <tbody className="divide-y divide-border">
              {rows.map(({ i, issuer, recipient, contract, project }) => (
                <tr key={i.id}>
                  <td className="px-3 py-2"><Link href={`/app/rechnungen/${i.id}`} className="font-medium text-brand hover:underline">{i.number ?? "Entwurf"}</Link> {i.isDemo && <DemoBadge />}</td>
                  <td className="px-3 py-2">{INVOICE_TYPES[i.type]}{i.type === "progress" ? ` ${i.sequenceNo}` : ""}</td>
                  <td className="px-3 py-2">{i.issuerOrgId === u.org.id ? recipient : issuer}</td>
                  <td className="px-3 py-2 text-xs">{project}<span className="block text-ink-3">{contract}</span></td>
                  <td className="px-3 py-2"><StatusBadge status={i.status} /></td>
                  <td className="px-3 py-2">{formatDate(i.dueDate)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatEUR(i.grossCents)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatEUR(i.payableCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
