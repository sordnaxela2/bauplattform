import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { Download } from "lucide-react";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/authz";
import { bankCanView, bankReportData } from "@/modules/reporting/bankReport";
import { audit } from "@/lib/audit";
import { PageHeader, Panel, Stat, DemoBadge, buttonClass, Badge } from "@/components/ui";
import { StatusBadge } from "@/components/status";
import { BudgetChart } from "@/components/charts";
import { formatEUR } from "@/lib/money";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Projektreport" };

export default async function BankProject({ params }: { params: Promise<{ projectId: string }> }) {
  const u = await requireUser();
  const { projectId } = await params;
  if (u.org.kind !== "bank" || !(await bankCanView(u.org.id, projectId))) notFound();
  const d = await bankReportData(projectId);
  await audit(db, { orgId: u.org.id, userId: u.id, action: "bank.project_viewed", entity: "project", entityId: projectId });
  const owner = await db.query.organizations.findFirst({ where: eq(schema.organizations.id, d.project.organizationId) });
  const t = d.totals;
  return (
    <div className="space-y-6">
      <PageHeader title={d.project.name} subtitle={`${owner?.name} · ${d.project.postalCode} ${d.project.city} · Stand ${formatDate(d.generatedAt)}`} breadcrumb={[{ href: "/app/bank", label: "Finanzierte Projekte" }]} badges={d.project.isDemo ? <DemoBadge /> : undefined}
        actions={<a href={`/api/bankreport/${projectId}`} className={buttonClass("primary")}><Download className="h-4 w-4" /> Bankreport (Excel)</a>} />
      <div className="grid grid-cols-2 gap-4 rounded-lg border border-border bg-surface p-4 md:grid-cols-6">
        <Stat label="Budget" value={formatEUR(t.currentCents, { compact: true })} /><Stat label="Vergeben inkl. Nachträge" value={formatEUR(t.awardedCents + t.approvedChangeCents, { compact: true })} />
        <Stat label="Prognose" value={formatEUR(t.forecastCents, { compact: true })} tone={t.varianceCents > 0 ? "bad" : "ok"} /><Stat label="Geprüft abgerechnet" value={formatEUR(t.approvedNetCents, { compact: true })} />
        <Stat label="Bezahlt (brutto)" value={formatEUR(t.paidGrossCents, { compact: true })} /><Stat label="Baufortschritt" value={d.latestProgress != null ? `${d.latestProgress} %` : "–"} />
      </div>
      {d.facility && <Panel title="Finanzierung"><div className="grid grid-cols-3 gap-4"><Stat label="Eigenkapital" value={formatEUR(d.facility.equityCents)} /><Stat label="Darlehen" value={formatEUR(d.facility.loanCents)} /><Stat label="Abgerufen" value={formatEUR(d.facility.drawnCents)} /></div>
        <ul className="mt-3 space-y-1 text-sm">{d.drawdowns.map((x) => <li key={x.id} className="flex justify-between"><span>Mittelabruf {x.number} · {formatDate(x.submittedAt)}</span><span>{formatEUR(x.amountCents)} <StatusBadge status={x.status} /></span></li>)}</ul></Panel>}
      <Panel title="Budget und Prognose je Gewerk"><BudgetChart data={d.rows.map((r) => ({ label: r.label, budget: r.currentCents, forecast: r.forecastCents, approved: r.approvedNetCents }))} /></Panel>
      <Panel title={`Geprüfte Rechnungen (${d.approvedInvoices.length})`} padded={false}>
        <ul className="divide-y divide-border text-sm">{d.approvedInvoices.map((i) => <li key={i.id} className="flex justify-between gap-2 px-4 py-2"><span>{i.number} · {i.issuer} · {formatDate(i.issueDate)}</span><span className="flex items-center gap-2 tabular-nums">{formatEUR(i.periodNetCents)} netto <StatusBadge status={i.status} /></span></li>)}</ul>
      </Panel>
      <p className="text-xs text-ink-3">Lesezugriff. Belege/Originalrechnungen einsehen: <Badge>noch nicht verfügbar</Badge>. Jeder Abruf wird protokolliert.</p>
    </div>
  );
}
