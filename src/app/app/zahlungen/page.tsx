import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/authz";
import { PageHeader, EmptyState, Alert } from "@/components/ui";
import { StatusBadge } from "@/components/status";
import { formatEUR } from "@/lib/money";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Zahlungen" };

export default async function Payments() {
  const u = await requireUser();
  const reqs = await db.select({ r: schema.paymentRequests, i: schema.invoices, issuer: schema.organizations.name }).from(schema.paymentRequests)
    .innerJoin(schema.invoices, eq(schema.invoices.id, schema.paymentRequests.invoiceId)).innerJoin(schema.organizations, eq(schema.organizations.id, schema.invoices.issuerOrgId))
    .where(eq(schema.paymentRequests.organizationId, u.org.id)).orderBy(desc(schema.paymentRequests.createdAt));
  const paid = await db.select({ p: schema.payments, number: schema.invoices.number, invoiceId: schema.invoices.id }).from(schema.payments).innerJoin(schema.invoices, eq(schema.invoices.id, schema.payments.invoiceId))
    .where(eq(schema.invoices.recipientOrgId, u.org.id)).orderBy(desc(schema.payments.paidOn));
  const open = reqs.filter((x) => x.i.status === "payment_released" || x.i.status === "partially_paid");
  return (
    <div className="space-y-6">
      <PageHeader title="Zahlungen" subtitle={`Freigegeben und offen: ${formatEUR(open.reduce((a, x) => a + x.i.payableCents - x.i.paidCents, 0))}`} />
      <Alert tone="info">Die Plattform führt keine Überweisungen aus und verwahrt keine Gelder. Freigegebene Rechnungen erscheinen hier als Zahlungsaufträge; nach Ausführung in Ihrem Banking erfassen Sie die Zahlung an der Rechnung. SEPA-Export bzw. Bankanbindung: noch nicht verfügbar.</Alert>
      <section>
        <h2 className="mb-2 text-sm font-semibold">Zur Zahlung freigegeben</h2>
        {!open.length ? <EmptyState title="Keine offenen Zahlungsaufträge" /> : (
          <ul className="divide-y divide-border rounded-lg border border-border bg-surface text-sm">
            {open.map(({ r, i, issuer }) => <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"><span><Link href={`/app/rechnungen/${i.id}`} className="font-medium text-brand hover:underline">{i.number}</Link> · {issuer} · IBAN beim Empfängerprofil · fällig {formatDate(i.dueDate)}</span><span className="flex items-center gap-2 tabular-nums">{formatEUR(i.payableCents - i.paidCents)} <StatusBadge status={i.status} /></span></li>)}
          </ul>
        )}
      </section>
      <section>
        <h2 className="mb-2 text-sm font-semibold">Erfasste Zahlungen</h2>
        {!paid.length ? <EmptyState title="Noch keine Zahlungen erfasst" /> : (
          <ul className="divide-y divide-border rounded-lg border border-border bg-surface text-sm">
            {paid.map(({ p, number, invoiceId }) => <li key={p.id} className="flex justify-between gap-2 px-4 py-2"><span>{formatDate(p.paidOn)} · <Link href={`/app/rechnungen/${invoiceId}`} className="text-brand hover:underline">{number}</Link> · {p.reference}</span><span className="tabular-nums">{formatEUR(p.amountCents)}</span></li>)}
          </ul>
        )}
      </section>
    </div>
  );
}
