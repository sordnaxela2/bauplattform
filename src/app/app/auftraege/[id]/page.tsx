import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser, loadContractForUser } from "@/lib/authz";
import { can } from "@/lib/permissions";
import { loadContractDetail } from "@/modules/contracts/service";
import { COUNTING_INVOICE_STATUSES } from "@/modules/invoices/service";
import { AppError } from "@/lib/errors";
import { Alert, Badge, DemoBadge, Input, KeyValue, PageHeader, Panel, Select, Stat, Textarea, NotAvailable } from "@/components/ui";
import { StatusBadge } from "@/components/status";
import { ActionButton, ActionForm, SubmitButton } from "@/components/forms";
import { createChangeOrderAction, decideChangeOrderAction, createInvoiceAction } from "@/app/actions/contracts";
import { formatEUR, formatQty, lineTotal } from "@/lib/money";
import { formatDate } from "@/lib/utils";
import { CONTRACT_TYPES, INVOICE_TYPES } from "@/lib/labels";

export const metadata = { title: "Auftrag" };

export default async function ContractPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ neu?: string }> }) {
  const u = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  let side: "client" | "contractor";
  try { ({ side } = await loadContractForUser(u, id)); } catch (e) { if (e instanceof AppError) notFound(); throw e; }
  const d = await loadContractDetail(id);
  const { contract: c } = d;
  const counting = d.invoices.filter((i) => (COUNTING_INVOICE_STATUSES as string[]).includes(i.status) && i.type !== "cancellation");
  const lastInv = counting.sort((a, b) => b.sequenceNo - a.sequenceNo)[0];
  const invoiced = lastInv?.cumulativeNetCents ?? 0;
  const paid = d.invoices.reduce((a, i) => a + i.paidCents, 0);
  const approvedCo = d.changeOrders.filter((x) => x.status === "approved").reduce((a, x) => a + x.netCents, 0);
  const openCo = d.changeOrders.filter((x) => x.status === "submitted").reduce((a, x) => a + x.netCents, 0);
  const draft = d.invoices.find((i) => i.status === "draft");
  const baseItems = d.items.filter((i) => !i.changeOrderId);
  return (
    <div className="space-y-6">
      <PageHeader title={d.tender.title} subtitle={`${c.number} · ${d.project.name} · ${side === "client" ? `Auftragnehmer: ${d.contractor.name}` : `Auftraggeber: ${d.client.name}`}`}
        breadcrumb={[{ href: side === "client" ? "/app/auftraege" : "/app/auftraege?sicht=ausfuehrung", label: "Aufträge" }]}
        badges={<><StatusBadge status={c.status} />{c.isDemo && <DemoBadge />}</>}
        actions={side === "contractor" && can(u.role, "invoice.create") && (draft ? <Link href={`/app/rechnungen/${draft.id}`} className="inline-flex h-9 items-center rounded-md bg-brand px-4 text-sm font-medium text-white">Rechnungsentwurf öffnen</Link>
          : <ActionButton variant="primary" size="md" action={createInvoiceAction.bind(null, c.id)} redirectTo="/app/rechnungen/{data}">Abschlagsrechnung erstellen</ActionButton>)} />
      {sp.neu && <Alert tone="ok" title="Auftrag vergeben">Der Vertrag wurde als Version 1 gespeichert (unveränderbar, mit Prüfsumme). Der Auftragnehmer wurde in der Plattform benachrichtigt.</Alert>}
      <div className="grid grid-cols-2 gap-4 rounded-lg border border-border bg-surface p-4 md:grid-cols-5">
        <Stat label="Ursprünglicher Auftrag" value={formatEUR(c.originalNetCents)} />
        <Stat label="Genehmigte Nachträge" value={formatEUR(approvedCo)} />
        <Stat label="Aktueller Auftragswert" value={formatEUR(c.currentNetCents)} />
        <Stat label="Offene Nachträge" value={formatEUR(openCo)} tone={openCo ? "warn" : undefined} />
        <Stat label="Abgerechnet (kumuliert, netto)" value={formatEUR(invoiced)} sub={`bezahlt ${formatEUR(paid)}`} />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <div className="space-y-6">
          <Panel title={`Vertragspositionen (${d.items.length})`} padded={false}>
            <div className="max-h-[480px] overflow-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="sticky top-0 border-b border-border bg-surface text-left text-xs text-ink-3"><tr><th className="px-3 py-2">OZ</th><th className="px-3 py-2">Leistung</th><th className="px-3 py-2 text-right">Menge</th><th className="px-3 py-2 text-right">EP</th><th className="px-3 py-2 text-right">GP</th></tr></thead>
                <tbody className="divide-y divide-border">
                  {d.items.map((i) => (
                    <tr key={i.id} className={i.changeOrderId ? "bg-brand-soft/40" : ""}><td className="px-3 py-1.5 font-mono text-xs">{i.ordinal}</td><td className="px-3 py-1.5">{i.shortText}</td><td className="whitespace-nowrap px-3 py-1.5 text-right tabular-nums">{formatQty(i.quantity)} {i.unit}</td><td className="px-3 py-1.5 text-right tabular-nums">{formatEUR(i.unitPriceCents)}</td><td className="px-3 py-1.5 text-right tabular-nums">{formatEUR(lineTotal(i.quantity, i.unitPriceCents))}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            {c.discountBp > 0 && <p className="border-t border-border px-3 py-2 text-xs text-ink-2">Vertraglicher Nachlass {c.discountBp / 100} % auf die Positionssumme ist im Auftragswert berücksichtigt.</p>}
          </Panel>
          <Panel title={`Nachträge (${d.changeOrders.length})`}>
            <ul className="space-y-3">
              {d.changeOrders.map((co) => (
                <li key={co.id} className="rounded-md border border-border p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2"><b>N{co.number}: {co.title}</b><span className="flex items-center gap-2"><span className="tabular-nums">{formatEUR(co.netCents)}</span><StatusBadge status={co.status} /></span></div>
                  <p className="mt-1 text-ink-2">{co.description}</p>
                  <p className="mt-1 text-xs text-ink-3">Begründung: {co.reason} · {formatQty(co.quantity)} {co.unit} × {formatEUR(co.unitPriceCents)}{co.scheduleImpactDays ? ` · Bauzeit +${co.scheduleImpactDays} Tage` : ""} · eingereicht {formatDate(co.createdAt)}</p>
                  {co.decisionNote && <p className="mt-1 text-xs">Entscheidung: {co.decisionNote}</p>}
                  {co.status === "submitted" && side === "client" && can(u.role, "changeorder.decide") && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <ActionForm action={decideChangeOrderAction.bind(null, co.id, true)} className="flex items-center gap-2"><input type="hidden" name="note" value="" /><SubmitButton size="sm" variant="success">Genehmigen</SubmitButton></ActionForm>
                      <details><summary className="cursor-pointer rounded-md border border-border px-3 py-1 text-sm">Ablehnen …</summary>
                        <ActionForm action={decideChangeOrderAction.bind(null, co.id, false)} className="mt-2 space-y-2"><Textarea name="note" rows={2} required placeholder="Begründung der Ablehnung" /><SubmitButton size="sm" variant="danger">Ablehnen</SubmitButton></ActionForm>
                      </details>
                    </div>
                  )}
                </li>
              ))}
              {!d.changeOrders.length && <li className="text-sm text-ink-3">Keine Nachträge.</li>}
            </ul>
            {can(u.role, "changeorder.create") && c.status === "active" && (
              <details className="mt-4 rounded-md border border-border">
                <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-brand">Nachtrag stellen …</summary>
                <ActionForm action={createChangeOrderAction.bind(null, c.id)} resetOnSuccess className="grid gap-3 p-3 md:grid-cols-2">
                  <label className="text-sm md:col-span-2">Titel<Input name="title" required placeholder="z. B. Zusätzliche Vorsatzschale Treppenhaus" /></label>
                  <label className="text-sm md:col-span-2">Leistungsbeschreibung<Textarea name="description" rows={3} required /></label>
                  <label className="text-sm md:col-span-2">Begründung (Anordnung, geänderte Planung, Mehrmengen …)<Textarea name="reason" rows={2} required /></label>
                  <label className="text-sm md:col-span-2">Betroffene Vertragsposition (optional)<Select name="affected"><option value="">–</option>{baseItems.map((i) => <option key={i.id} value={i.id}>{i.ordinal} {i.shortText.slice(0, 80)}</option>)}</Select></label>
                  <label className="text-sm">Menge<Input name="quantity" inputMode="decimal" required /></label>
                  <label className="text-sm">Einheit<Input name="unit" defaultValue="m2" required /></label>
                  <label className="text-sm">Einheitspreis netto (€)<Input name="unitPrice" inputMode="decimal" required /></label>
                  <label className="text-sm">Auswirkung Bauzeit (Tage)<Input name="days" inputMode="numeric" defaultValue="0" /></label>
                  <div className="md:col-span-2"><SubmitButton size="sm">Nachtrag einreichen</SubmitButton><p className="mt-1 text-xs text-ink-3">Nur genehmigte Nachträge erhöhen den Auftragswert. Fotos/Anlagen zum Nachtrag: <NotAvailable /></p></div>
                </ActionForm>
              </details>
            )}
          </Panel>
        </div>
        <div className="space-y-6">
          <Panel title="Rechnungen" padded={false}>
            <ul className="divide-y divide-border text-sm">
              {d.invoices.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-2 px-4 py-2.5">
                  <Link href={`/app/rechnungen/${i.id}`} className="text-brand hover:underline">{i.number ?? "Entwurf"} · {INVOICE_TYPES[i.type]} {i.type !== "cancellation" ? `Nr. ${i.sequenceNo}` : ""}</Link>
                  <span className="flex items-center gap-2"><span className="tabular-nums">{formatEUR(i.grossCents)}</span><StatusBadge status={i.status} /></span>
                </li>
              ))}
              {!d.invoices.length && <li className="px-4 py-3 text-ink-3">Noch keine Rechnungen.</li>}
            </ul>
          </Panel>
          <Panel title="Vertragsdaten">
            <KeyValue items={[["Vertragsart", CONTRACT_TYPES[c.contractType]], ["Beauftragt am", formatDate(c.awardedAt)], ["Ausführung", `${formatDate(c.executionStart)} – ${formatDate(c.executionEnd)}`], ["Zahlungsziel", `${c.paymentTermsDays} Tage`], ["Sicherheitseinbehalt", c.retentionBp ? `${c.retentionBp / 100} %` : "keiner"], ["Skonto", c.cashDiscountBp ? `${c.cashDiscountBp / 100} % in ${c.cashDiscountDays ?? "–"} Tagen` : "–"], ["Umsatzsteuer", c.reverseCharge13b ? "§ 13b UStG (Steuerschuldnerschaft des Leistungsempfängers)" : `${c.vatBp / 100} %`]]} />
            {c.awardNote && <p className="mt-3 text-xs text-ink-2"><b>Vergabevermerk:</b> {c.awardNote}</p>}
          </Panel>
          <Panel title="Vertragsversionen">
            <ul className="space-y-2 text-sm">
              {d.versions.map((v) => <li key={v.id} className="flex justify-between gap-2"><span>V{v.version}: {v.reason}<span className="block font-mono text-[10px] text-ink-3" title="SHA-256 des Snapshots">{v.sha256.slice(0, 16)}…</span></span><span className="text-right tabular-nums">{formatEUR(v.netTotalCents)}<span className="block text-xs text-ink-3">{formatDate(v.createdAt)}</span></span></li>)}
            </ul>
          </Panel>
          <Panel title="Baufortschritt, Aufmaß, Kommunikation"><p className="text-sm text-ink-2">Bautagebuch, Aufmaßblätter und auftragsbezogener Chat: <Badge>noch nicht verfügbar</Badge>. Abgerechnet wird derzeit über kumulierte Mengen bzw. Prozentangaben in der Abschlagsrechnung.</p></Panel>
        </div>
      </div>
    </div>
  );
}
