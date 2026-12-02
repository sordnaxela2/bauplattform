import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/authz";
import { PageHeader, EmptyState, Alert, Input, Badge, buttonClass } from "@/components/ui";
import { can } from "@/lib/permissions";
import { payablesForSepa } from "@/modules/accounting/service";
import { StatusBadge } from "@/components/status";
import { formatEUR } from "@/lib/money";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Zahlungen" };

export default async function Payments({ searchParams }: { searchParams: Promise<{ fehler?: string }> }) {
  const u = await requireUser();
  const sp = await searchParams;
  const sepa = await payablesForSepa(u.org.id);
  const mayExport = can(u.role, "invoice.release_payment") || can(u.role, "accounting.export");
  const nextBankDay = (() => { const d = new Date(); d.setDate(d.getDate() + 1); while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1); return d.toISOString().slice(0, 10); })();
  const orgIban = (await db.query.organizations.findFirst({ where: eq(schema.organizations.id, u.org.id) }))?.iban;
  const reqs = await db.select({ r: schema.paymentRequests, i: schema.invoices, issuer: schema.organizations.name }).from(schema.paymentRequests)
    .innerJoin(schema.invoices, eq(schema.invoices.id, schema.paymentRequests.invoiceId)).innerJoin(schema.organizations, eq(schema.organizations.id, schema.invoices.issuerOrgId))
    .where(eq(schema.paymentRequests.organizationId, u.org.id)).orderBy(desc(schema.paymentRequests.createdAt));
  const paid = await db.select({ p: schema.payments, number: schema.invoices.number, invoiceId: schema.invoices.id }).from(schema.payments).innerJoin(schema.invoices, eq(schema.invoices.id, schema.payments.invoiceId))
    .where(eq(schema.invoices.recipientOrgId, u.org.id)).orderBy(desc(schema.payments.paidOn));
  const open = reqs.filter((x) => x.i.status === "payment_released" || x.i.status === "partially_paid");
  return (
    <div className="space-y-6">
      <PageHeader title="Zahlungen" subtitle={`Freigegeben und offen: ${formatEUR(open.reduce((a, x) => a + x.i.payableCents - x.i.paidCents, 0))}`} />
      {sp.fehler && <Alert tone="bad">{sp.fehler}</Alert>}
      <Alert tone="info">Die Plattform führt keine Überweisungen aus und verwahrt keine Gelder. Für freigegebene Rechnungen erzeugen Sie hier eine SEPA-Überweisungsdatei (pain.001), die Sie im Online-Banking hochladen und dort freigeben. Nach Ausführung erfassen Sie die Zahlung an der Rechnung.</Alert>
      <section>
        <h2 className="mb-2 text-sm font-semibold">Zur Zahlung freigegeben</h2>
        {!sepa.length ? <EmptyState title="Keine offenen Zahlungsaufträge" /> : (
          <form action="/api/zahlungen/sepa" method="post" className="space-y-3">
            <div className="overflow-x-auto rounded-lg border border-border bg-surface">
              <table className="w-full min-w-[900px] text-sm">
                <thead className="bg-subtle text-left text-xs text-ink-2"><tr><th className="px-3 py-2"></th><th className="px-3 py-2">Rechnung</th><th className="px-3 py-2">Empfänger / IBAN</th><th className="px-3 py-2">fällig</th><th className="px-3 py-2 text-right">offen</th><th className="px-3 py-2 text-right">Bauabzugsteuer</th><th className="px-3 py-2 text-right">Überweisung</th><th className="px-3 py-2">Status</th></tr></thead>
                <tbody className="divide-y divide-border">
                  {sepa.map((x) => (
                    <tr key={x.invoice.id}>
                      <td className="px-3 py-2"><input type="checkbox" name="invoice" value={x.invoice.id} defaultChecked={x.ibanOk && x.request.status !== "exported"} disabled={!x.ibanOk} aria-label={`${x.invoice.number} auswählen`} /></td>
                      <td className="px-3 py-2"><Link href={`/app/rechnungen/${x.invoice.id}`} className="font-medium text-brand hover:underline">{x.invoice.number}</Link></td>
                      <td className="px-3 py-2">{x.issuer.name}<span className={`block font-mono text-xs ${x.ibanOk ? "text-ink-3" : "text-bad"}`}>{x.issuer.iban ?? "keine IBAN hinterlegt"}{x.issuer.iban && !x.ibanOk && " (ungültig)"}</span></td>
                      <td className="px-3 py-2">{formatDate(x.invoice.dueDate)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatEUR(x.openCents)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{x.withholdCents ? <span className="text-warn">− {formatEUR(x.withholdCents)}</span> : "–"}</td>
                      <td className="px-3 py-2 text-right font-medium tabular-nums">{formatEUR(x.transferCents)}</td>
                      <td className="px-3 py-2"><StatusBadge status={x.invoice.status} />{x.request.status === "exported" && <Badge tone="info" className="ml-1">SEPA exportiert</Badge>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {sepa.some((x) => x.withholdCents) && <p className="text-xs text-warn">Bauabzugsteuer (§ 48 EStG): Ohne gültige Freistellungsbescheinigung werden 15 % einbehalten. Anmeldung und Abführung an das Finanzamt des Leistenden bis zum 10. des Folgemonats erledigen Sie selbst.</p>}
            {mayExport && (orgIban ? (
              <div className="flex flex-wrap items-end gap-3">
                <label className="text-sm">Ausführungsdatum<Input type="date" name="executionDate" defaultValue={nextBankDay} className="w-44" required /></label>
                <button className={buttonClass("primary")}>SEPA-Datei erzeugen</button>
                <span className="text-xs text-ink-3">Belastet wird {orgIban}.</span>
              </div>
            ) : <Alert tone="warn">Für die SEPA-Datei fehlt Ihre IBAN im <Link href="/app/profil" className="underline">Unternehmensprofil</Link>.</Alert>)}
          </form>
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
