import { notFound } from "next/navigation";
import { requireUser } from "@/lib/authz";
import { AppError } from "@/lib/errors";
import { loadBuyerRequestForPrint } from "@/modules/sales/service";
import { PageHeader, Alert, DemoBadge } from "@/components/ui";
import { PrintButton } from "@/app/app/rechnungen/[id]/InvoiceClient";
import { formatEUR } from "@/lib/money";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Zahlungsaufforderung" };
const pct = (bp: number) => `${(bp / 100).toLocaleString("de-DE", { maximumFractionDigits: 2 })} %`;

export default async function BuyerRequestPrint({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  const { id } = await params;
  let d;
  try { d = await loadBuyerRequestForPrint({ userId: u.id, orgId: u.org.id, role: u.role }, id); } catch (e) { if (e instanceof AppError) notFound(); throw e; }
  const { request: r, unit, project, org, history } = d;
  const prev = history.filter((h) => h.installmentNo < r.installmentNo && h.status !== "cancelled");
  const cumPrev = prev.reduce((a, h) => a + h.amountCents, 0);
  const paidPrev = prev.reduce((a, h) => a + h.paidCents, 0);
  return (
    <div className="space-y-4">
      <PageHeader title={`Zahlungsaufforderung ${r.number}`} breadcrumb={[{ href: `/app/projekte/${project.id}/vertrieb`, label: "Vertrieb & MaBV-Raten" }]}
        badges={project.isDemo ? <DemoBadge /> : undefined} actions={<PrintButton />} />
      <div className="no-print"><Alert tone="info">Das Schreiben wird nicht versendet. Drucken Sie es als PDF und senden Sie es selbst an den Käufer.</Alert></div>
      <article className="print-area mx-auto max-w-[800px] space-y-6 rounded-lg border border-border bg-surface p-10 text-sm leading-relaxed">
        <header className="flex justify-between gap-6">
          <div className="text-xs text-ink-3">{org.name} · {org.street} · {org.postalCode} {org.city}
            <div className="mt-4 text-sm text-ink">{unit.buyerName}<br />{(unit.buyerAddress ?? "").split(",").map((l, i) => <span key={i}>{l.trim()}<br /></span>)}</div>
          </div>
          <div className="text-right text-xs">
            <b className="text-sm">{org.name}</b><br />{org.street}<br />{org.postalCode} {org.city}<br />{org.phone && <>Tel. {org.phone}<br /></>}{org.email}
            <div className="mt-4">Datum: {formatDate(r.issuedOn)}<br />Nr.: {r.number}</div>
          </div>
        </header>
        <h1 className="text-base font-semibold">Zahlungsaufforderung – {r.installmentNo}. Kaufpreisrate nach § 3 Abs. 2 MaBV<br />
          <span className="font-normal">Bauvorhaben {project.name}, {project.street} {project.postalCode} {project.city} · Einheit {unit.label}</span></h1>
        <p>Sehr geehrte Damen und Herren,</p>
        <p>gemäß dem notariellen Kaufvertrag vom {formatDate(unit.contractSignedOn)}{unit.notary && ` (Notar ${unit.notary}`}{unit.deedNo && `, UR-Nr. ${unit.deedNo}`}{unit.notary && ")"} sind folgende Bauabschnitte fertiggestellt:</p>
        <ul className="list-disc pl-6">{r.milestones.map((m) => <li key={m.code}>{m.label} – erreicht am {formatDate(m.reachedOn)}</li>)}</ul>
        <p>Die Voraussetzungen des § 3 Abs. 1 MaBV liegen vor. Wir bitten um Zahlung der {r.installmentNo}. Rate:</p>
        <table className="w-full">
          <tbody>
            <tr><td className="py-1">Kaufpreis</td><td className="py-1 text-right tabular-nums">{formatEUR(unit.purchasePriceCents)}</td></tr>
            <tr><td className="py-1">{r.installmentNo}. Rate ({pct(r.shareBp)} des Kaufpreises)</td><td className="py-1 text-right tabular-nums">{formatEUR(r.grossCents)}</td></tr>
            {r.securityWithheldCents > 0 && <tr><td className="py-1">abzüglich Sicherheitseinbehalt 5 % nach § 650m Abs. 2 BGB</td><td className="py-1 text-right tabular-nums">− {formatEUR(r.securityWithheldCents)}</td></tr>}
            {r.securityWithheldCents < 0 && <tr><td className="py-1">zuzüglich Sicherheitseinbehalt aus der 1. Rate (nach vollständiger Fertigstellung)</td><td className="py-1 text-right tabular-nums">+ {formatEUR(-r.securityWithheldCents)}</td></tr>}
            <tr className="border-t border-ink font-semibold"><td className="py-1">Zahlbetrag</td><td className="py-1 text-right tabular-nums">{formatEUR(r.amountCents)}</td></tr>
          </tbody>
        </table>
        {prev.length > 0 && <p className="text-xs text-ink-3">Bisher angefordert: {formatEUR(cumPrev)} · davon bei uns eingegangen: {formatEUR(paidPrev)}.</p>}
        <p>Bitte überweisen Sie den Betrag bis zum <b>{formatDate(r.dueOn)}</b> auf das {org.iban ? <>Konto <b>IBAN {org.iban}</b>{org.bic && ` (BIC ${org.bic})`}</> : "im Kaufvertrag genannte Konto"} unter Angabe des Verwendungszwecks <b>„{r.number} {unit.label}“</b>.{project.encumbranceReleaseOn && " Sofern im Kaufvertrag ein Zahlungsweg über die finanzierende Bank (Freistellungserklärung) vereinbart ist, gilt dieser."}</p>
        <p>Mit freundlichen Grüßen<br /><br />{org.name}</p>
        <footer className="border-t border-border pt-3 text-[11px] text-ink-3">{org.name}{org.taxNumber && ` · St.-Nr. ${org.taxNumber}`}{org.vatId && ` · USt-IdNr. ${org.vatId}`}{org.iban && ` · IBAN ${org.iban}`}</footer>
      </article>
    </div>
  );
}
