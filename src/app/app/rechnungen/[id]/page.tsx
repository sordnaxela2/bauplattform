import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser, loadInvoiceForUser } from "@/lib/authz";
import { can } from "@/lib/permissions";
import { loadInvoiceDetail, invoiceChecks } from "@/modules/invoices/service";
import { invoiceReviewHints, AI_PROVIDER_LABEL } from "@/modules/ai/provider";
import { AppError } from "@/lib/errors";
import { Alert, Badge, DemoBadge, Input, PageHeader, Panel, Textarea, buttonClass } from "@/components/ui";
import { StatusBadge } from "@/components/status";
import { ActionForm, SubmitButton } from "@/components/forms";
import { decideInvoiceAction, recordPaymentAction, cancelInvoiceAction } from "@/app/actions/contracts";
import { formatEUR, formatQty, centsToInput } from "@/lib/money";
import { formatDate } from "@/lib/utils";
import { INVOICE_TYPES } from "@/lib/labels";
import { InvoiceDraftEditor, PrintButton } from "./InvoiceClient";
import { Download } from "lucide-react";
import { xrechnungForInvoice } from "@/modules/einvoice/service";

export const metadata = { title: "Rechnung" };
const STAGES = [
  { stage: "technical", from: "submitted", label: "Sachliche/technische Prüfung", perm: "invoice.approve.technical" },
  { stage: "commercial", from: "technically_approved", label: "Kaufmännische Prüfung", perm: "invoice.approve.commercial" },
  { stage: "payment_release", from: "commercially_approved", label: "Zahlungsfreigabe", perm: "invoice.release_payment" },
] as const;

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  const { id } = await params;
  let side: "issuer" | "recipient";
  try { ({ side } = await loadInvoiceForUser(u, id)); } catch (e) { if (e instanceof AppError) notFound(); throw e; }
  const d = await loadInvoiceDetail(id);
  const inv = d.invoice;
  if (side === "recipient" && inv.status === "draft") notFound();
  const checks = inv.contractId ? await invoiceChecks(id) : [];
  const xr = inv.status === "draft" ? { ok: false as const, missing: [] as string[] } : await xrechnungForInvoice(id);
  const steps = ((inv.calculation as { steps?: { label: string; cents: number }[] })?.steps) ?? [];
  const warnings = ((inv.calculation as { warnings?: string[] })?.warnings) ?? [];
  const pct = (q: string, c: string) => (Number(c) > 0 ? (Number(q) / Number(c)) * 100 : 0);
  const hints = invoiceReviewHints({ lines: d.items.map((l) => ({ ordinal: l.ordinal, shortText: l.shortText, cumulativePct: pct(l.cumulativeQuantity, l.contractQuantity), previousPct: pct(l.previousQuantity, l.contractQuantity) })), overContract: !!d.contract && inv.cumulativeNetCents > d.contract.currentNetCents, missingPeriod: !inv.servicePeriodStart || !inv.servicePeriodEnd });
  const stage = STAGES.find((s) => s.from === inv.status);
  const draft = inv.status === "draft" && side === "issuer";
  const title = `${INVOICE_TYPES[inv.type]}${inv.type === "progress" ? ` Nr. ${inv.sequenceNo}` : ""} ${inv.number ?? "(Entwurf)"}`;

  return (
    <div className="space-y-6">
      <PageHeader title={title} subtitle={`${d.issuer.name} → ${d.recipient?.name ?? "–"}${d.contract ? ` · Auftrag ${d.contract.number}` : ""}`}
        breadcrumb={[{ href: side === "issuer" ? "/app/rechnungen?sicht=ausgang" : "/app/rechnungen?sicht=eingang", label: "Rechnungen" }, ...(d.contract ? [{ href: `/app/auftraege/${d.contract.id}`, label: d.contract.number }] : [])]}
        badges={<><StatusBadge status={inv.status} />{inv.isDemo && <DemoBadge />}{inv.finalSha256 && <Badge tone="info">festgeschrieben</Badge>}</>}
        actions={!draft && <PrintButton />} />
      {draft ? (
        <InvoiceDraftEditor invoice={{ id: inv.id, type: inv.type as "progress" | "final", servicePeriodStart: inv.servicePeriodStart, servicePeriodEnd: inv.servicePeriodEnd }}
          lines={d.items.map((l) => ({ id: l.id, contractItemId: l.contractItemId, ordinal: l.ordinal, shortText: l.shortText, unit: l.unit, contractQuantity: l.contractQuantity, previousQuantity: l.previousQuantity, cumulativeQuantity: l.cumulativeQuantity, unitPriceCents: l.unitPriceCents, cumulativeNetCents: l.cumulativeNetCents }))}
          steps={steps} warnings={warnings} checks={checks} hints={hints} aiLabel={AI_PROVIDER_LABEL()} hasTaxId={!!(d.issuer.vatId || d.issuer.taxNumber)} />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
          <div className="print-area space-y-6 rounded-lg border border-border bg-surface p-6">
            <div className="flex flex-wrap justify-between gap-4 text-sm">
              <div><b>{d.issuer.name}</b><br />{d.issuer.street}<br />{d.issuer.postalCode} {d.issuer.city}<br />{d.issuer.vatId ? `USt-IdNr. ${d.issuer.vatId}` : d.issuer.taxNumber ? `St.-Nr. ${d.issuer.taxNumber}` : ""}</div>
              <div className="text-right"><b>{d.recipient?.name}</b><br />{d.recipient?.street}<br />{d.recipient?.postalCode} {d.recipient?.city}</div>
            </div>
            <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              <div><span className="block text-xs text-ink-3">Rechnungsnummer</span>{inv.number}</div><div><span className="block text-xs text-ink-3">Rechnungsdatum</span>{formatDate(inv.issueDate)}</div>
              <div><span className="block text-xs text-ink-3">Leistungszeitraum</span>{formatDate(inv.servicePeriodStart)} – {formatDate(inv.servicePeriodEnd)}</div><div><span className="block text-xs text-ink-3">Fällig</span>{formatDate(inv.dueDate)}</div>
            </div>
            {inv.type === "cancellation" ? <p className="text-sm">Stornierung der Rechnung. Grund: {(inv.calculation as { reason?: string })?.reason}</p> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead className="text-left text-xs text-ink-2"><tr className="border-b border-border"><th className="py-1.5">OZ</th><th>Leistung</th><th className="text-right">Vertrag</th><th className="text-right">bisher</th><th className="text-right">kumuliert</th><th className="text-right">EP</th><th className="text-right">kumuliert €</th></tr></thead>
                  <tbody>{d.items.filter((l) => Number(l.cumulativeQuantity) > 0).map((l) => (
                    <tr key={l.id} className="border-b border-border/60"><td className="py-1 font-mono text-xs">{l.ordinal}</td><td>{l.shortText}</td><td className="text-right tabular-nums">{formatQty(l.contractQuantity)} {l.unit}</td><td className="text-right tabular-nums">{formatQty(l.previousQuantity)}</td><td className="text-right tabular-nums">{formatQty(l.cumulativeQuantity)}</td><td className="text-right tabular-nums">{formatEUR(l.unitPriceCents)}</td><td className="text-right tabular-nums">{formatEUR(l.cumulativeNetCents)}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            )}
            <CalcSteps steps={steps} fallback={[{ label: "Netto", cents: inv.periodNetCents }, { label: "USt.", cents: inv.vatCents }, { label: "Brutto", cents: inv.grossCents }]} />
            {inv.reverseCharge13b && <p className="text-xs">Steuerschuldnerschaft des Leistungsempfängers gemäß § 13b UStG.</p>}
            {inv.finalSha256 && <p className="font-mono text-[10px] text-ink-3">Festgeschrieben am {formatDate(inv.finalizedAt)} · SHA-256 {inv.finalSha256}</p>}
          </div>
          <div className="no-print space-y-6">
            <Panel title="Automatische Prüfung">
              <ul className="space-y-1.5 text-sm">{checks.map((c, i) => <li key={i} className={c.level === "error" ? "text-bad" : c.level === "warning" ? "text-warn" : "text-ok"}>{c.level === "ok" ? "✓" : "!"} {c.message}</li>)}</ul>
              {hints.length > 0 && <div className="mt-3 border-t border-border pt-3"><p className="mb-1 text-xs font-medium">Prüfhinweise <Badge tone="info">{AI_PROVIDER_LABEL()}</Badge></p><ul className="space-y-1 text-xs text-ink-2">{hints.map((h, i) => <li key={i}>{h.text}</li>)}</ul></div>}
            </Panel>
            <Panel title="Freigabeverlauf">
              <ol className="space-y-2 text-sm">
                {STAGES.map((s) => { const a = d.approvals.filter((x) => x.a.stage === s.stage).at(-1); return (
                  <li key={s.stage} className="flex justify-between gap-2"><span>{s.label}</span><span className="text-right text-xs">{a ? <><StatusBadge status={a.a.decision === "approved" ? "approved" : a.a.decision === "rejected" ? "rejected" : "submitted"} /><span className="block text-ink-3">{a.user}, {formatDate(a.a.createdAt)}</span>{a.a.note && <span className="block">{a.a.note}</span>}</> : <span className="text-ink-3">offen</span>}</span></li>
                ); })}
              </ol>
              {side === "recipient" && stage && (can(u.role, stage.perm) ? (
                <div className="mt-4 space-y-2 border-t border-border pt-4">
                  <p className="text-sm font-medium">{stage.label}</p>
                  <ActionForm action={decideInvoiceAction.bind(null, inv.id, stage.stage, "approved")}><input type="hidden" name="note" value="" /><SubmitButton size="sm" variant="success">{stage.stage === "payment_release" ? `Zahlung über ${formatEUR(inv.payableCents - inv.paidCents)} freigeben` : "Prüfung bestätigen"}</SubmitButton></ActionForm>
                  {stage.stage === "payment_release" && <p className="text-xs text-ink-3">Die Freigabe erzeugt einen Zahlungsauftrag zur Ausführung in Ihrem Banking. Die Plattform überweist kein Geld.</p>}
                  <details><summary className="cursor-pointer text-sm text-ink-2">Zurückgeben oder ablehnen …</summary>
                    <div className="mt-2 grid gap-2">
                      <ActionForm action={decideInvoiceAction.bind(null, inv.id, stage.stage, "returned")} className="space-y-2"><Textarea name="note" rows={2} required placeholder="Was muss geklärt werden?" /><SubmitButton size="sm" variant="secondary">Zur Klärung zurückgeben</SubmitButton></ActionForm>
                      <ActionForm action={decideInvoiceAction.bind(null, inv.id, stage.stage, "rejected")} className="space-y-2"><Textarea name="note" rows={2} required placeholder="Ablehnungsgrund" /><SubmitButton size="sm" variant="danger">Ablehnen</SubmitButton></ActionForm>
                    </div>
                  </details>
                </div>
              ) : <p className="mt-3 text-xs text-ink-3">Für „{stage.label}“ fehlt Ihnen die Berechtigung.</p>)}
            </Panel>
            <Panel title="Zahlungen">
              <ul className="space-y-1 text-sm">{d.payments.map((p) => <li key={p.id} className="flex justify-between"><span>{formatDate(p.paidOn)} · {p.reference}</span><span className="tabular-nums">{formatEUR(p.amountCents)}</span></li>)}{!d.payments.length && <li className="text-ink-3">Keine Zahlungen erfasst.</li>}</ul>
              <p className="mt-2 text-sm">Offen: <b>{formatEUR(Math.max(0, inv.payableCents - inv.paidCents))}</b></p>
              {side === "recipient" && ["payment_released", "partially_paid"].includes(inv.status) && can(u.role, "invoice.release_payment") && (
                <ActionForm action={recordPaymentAction.bind(null, inv.id)} className="mt-3 grid gap-2 border-t border-border pt-3 sm:grid-cols-2">
                  <label className="text-xs">Betrag (€)<Input name="amount" inputMode="decimal" defaultValue={centsToInput(inv.payableCents - inv.paidCents)} required /></label>
                  <label className="text-xs">Bezahlt am<Input name="paidOn" type="date" defaultValue={new Date().toISOString().slice(0, 10)} required /></label>
                  <label className="text-xs sm:col-span-2">Verwendungszweck<Input name="reference" defaultValue={inv.number ?? ""} /></label>
                  <div className="sm:col-span-2"><SubmitButton size="sm">Erfolgte Zahlung erfassen</SubmitButton><p className="mt-1 text-xs text-ink-3">Erfassen Sie hier eine Überweisung, die Sie in Ihrem Banking ausgeführt haben.</p></div>
                </ActionForm>
              )}
            </Panel>
            {side === "issuer" && inv.type !== "cancellation" && inv.status !== "cancelled" && inv.paidCents === 0 && inv.status !== "draft" && (
              <Panel title="Stornieren">
                <ActionForm action={cancelInvoiceAction.bind(null, inv.id)} className="space-y-2"><Textarea name="reason" rows={2} required placeholder="Stornogrund" /><SubmitButton size="sm" variant="danger">Stornorechnung erstellen</SubmitButton></ActionForm>
                <p className="mt-1 text-xs text-ink-3">Die Originalrechnung bleibt unverändert erhalten.</p>
              </Panel>
            )}
            {inv.correctsInvoiceId && <p className="text-sm"><Link className="text-brand hover:underline" href={`/app/rechnungen/${inv.correctsInvoiceId}`}>Zur stornierten Rechnung</Link></p>}
            <Panel title="E-Rechnung (XRechnung 3.0, EN 16931)">
              {xr.ok ? (
                <div className="space-y-2 text-sm">
                  <a href={`/api/rechnungen/${inv.id}/xrechnung`} className={buttonClass("secondary", "sm")}><Download className="h-4 w-4" /> XRechnung (CII-XML) herunterladen</a>
                  <p className="text-xs text-ink-3">Strukturierte E-Rechnung nach § 14 UStG, Syntax UN/CEFACT CII. Abschläge werden periodengerecht abgebildet, die kumulative Herleitung steht als Bemerkung in der Datei. Für den Versand per E-Mail oder Peppol an den Empfänger: Die Plattform versendet nichts.</p>
                </div>
              ) : (
                <div className="space-y-2 text-sm">
                  <p className="text-ink-2">Für eine gültige E-Rechnung fehlen noch:</p>
                  <ul className="list-disc pl-5 text-warn">{xr.missing.map((m) => <li key={m}>{m}</li>)}</ul>
                  {side === "issuer" && <Link href="/app/profil" className="text-brand hover:underline">Im Unternehmensprofil ergänzen</Link>}
                </div>
              )}
            </Panel>
          </div>
        </div>
      )}
      {draft && warnings.length === 0 && !checks.length && <Alert tone="info">Keine Positionen.</Alert>}
    </div>
  );
}

function CalcSteps({ steps, fallback }: { steps: { label: string; cents: number }[]; fallback: { label: string; cents: number }[] }) {
  const s = steps.length ? steps : fallback;
  return (
    <table className="ml-auto w-full max-w-md text-sm"><tbody>
      {s.map((x, i) => <tr key={i} className={i === s.length - 1 ? "border-t-2 border-ink font-semibold" : ""}><td className="py-0.5">{x.label}</td><td className="text-right tabular-nums">{formatEUR(x.cents)}</td></tr>)}
    </tbody></table>
  );
}
