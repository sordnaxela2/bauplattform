import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/authz";
import { PageHeader, EmptyState, Alert, Badge, Input, buttonClass } from "@/components/ui";
import { can } from "@/lib/permissions";
import { sepaCandidates } from "@/modules/exports/service";
import { StatusBadge } from "@/components/status";
import { formatEUR } from "@/lib/money";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Zahlungen" };

export default async function Payments({ searchParams }: { searchParams: Promise<{ fehler?: string }> }) {
  const u = await requireUser();
  const { fehler } = await searchParams;
  const sepa = (await sepaCandidates(u.org.id)).filter((c) => c.openCents > 0);
  const mayExport = can(u.role, "invoice.release_payment");
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const reqs = await db.select({ r: schema.paymentRequests, i: schema.invoices, issuer: schema.organizations.name }).from(schema.paymentRequests)
    .innerJoin(schema.invoices, eq(schema.invoices.id, schema.paymentRequests.invoiceId)).innerJoin(schema.organizations, eq(schema.organizations.id, schema.invoices.issuerOrgId))
    .where(eq(schema.paymentRequests.organizationId, u.org.id)).orderBy(desc(schema.paymentRequests.createdAt));
  const paid = await db.select({ p: schema.payments, number: schema.invoices.number, invoiceId: schema.invoices.id }).from(schema.payments).innerJoin(schema.invoices, eq(schema.invoices.id, schema.payments.invoiceId))
    .where(eq(schema.invoices.recipientOrgId, u.org.id)).orderBy(desc(schema.payments.paidOn));
  const open = reqs.filter((x) => x.i.status === "payment_released" || x.i.status === "partially_paid");
  return (
    <div className="space-y-6">
      <PageHeader title="Zahlungen" subtitle={`Freigegeben und offen: ${formatEUR(open.reduce((a, x) => a + x.i.payableCents - x.i.paidCents, 0))}`} />
      <Alert tone="info">Die Plattform führt keine Überweisungen aus und verwahrt keine Gelder. Freigegebene Rechnungen erscheinen hier als Zahlungsaufträge; nach Ausführung in Ihrem Banking erfassen Sie die Zahlung an der Rechnung. Für die Ausführung können Sie eine SEPA-Überweisungsdatei erzeugen und in Ihr Online-Banking hochladen; dort prüfen und autorisieren Sie die Zahlungen. Direkte Bankanbindung (EBICS/FinTS): noch nicht verfügbar.</Alert>
      {fehler && <Alert tone="bad">{fehler}</Alert>}
      <section>
        <h2 className="mb-2 text-sm font-semibold">Zur Zahlung freigegeben</h2>
        {!open.length ? <EmptyState title="Keine offenen Zahlungsaufträge" /> : (
          <ul className="divide-y divide-border rounded-lg border border-border bg-surface text-sm">
            {open.map(({ r, i, issuer }) => <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"><span><Link href={`/app/rechnungen/${i.id}`} className="font-medium text-brand hover:underline">{i.number}</Link> · {issuer} · IBAN beim Empfängerprofil · fällig {formatDate(i.dueDate)}</span><span className="flex items-center gap-2 tabular-nums">{formatEUR(i.payableCents - i.paidCents)} <StatusBadge status={i.status} /></span></li>)}
          </ul>
        )}
      </section>
      {sepa.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold">SEPA-Überweisungsdatei erzeugen</h2>
          <form method="post" action="/api/export/sepa" className="space-y-3 rounded-lg border border-border bg-surface p-4">
            <ul className="divide-y divide-border text-sm">
              {sepa.map((c) => (
                <li key={c.requestId} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <label className="flex items-center gap-2"><input type="checkbox" name="request" value={c.requestId} defaultChecked={!c.problems.length && c.requestStatus !== "exported"} disabled={!!c.problems.length || !mayExport} />
                    <span>{c.number} · {c.issuer} · fällig {formatDate(c.dueDate)}{c.requestStatus === "exported" && <> <Badge tone="info">bereits exportiert</Badge></>}</span></label>
                  <span className="tabular-nums">{formatEUR(c.openCents)}</span>
                  {c.problems.map((p, i) => <span key={i} className="w-full text-xs text-warn">{p}</span>)}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-sm">Ausführungsdatum<Input type="date" name="executionDate" defaultValue={tomorrow} min={new Date().toISOString().slice(0, 10)} required /></label>
              <button type="submit" disabled={!mayExport} className={buttonClass("primary", "md", "disabled:opacity-50")}>SEPA-Datei (pain.001) herunterladen</button>
            </div>
            <p className="text-xs text-ink-3">Format pain.001.001.09 (Überweisung). Die Datei löst keine Zahlung aus. Nach der Ausführung im Banking die Zahlung an der Rechnung erfassen. Ohne gültige Freistellungsbescheinigung (§ 48b EStG) sind Zahlungen gesperrt, bis die Bauabzugsteuer geklärt ist.</p>
          </form>
        </section>
      )}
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
