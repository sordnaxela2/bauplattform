import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { Download } from "lucide-react";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/authz";
import { can } from "@/lib/permissions";
import { projectControlling } from "@/modules/controlling/service";
import { Alert, Badge, DemoBadge, Input, LinkButton, PageHeader, Panel, Select, Stat, buttonClass } from "@/components/ui";
import { StatusBadge } from "@/components/status";
import { ActionButton, ActionForm, SubmitButton } from "@/components/forms";
import { BudgetChart, CashflowChart } from "@/components/charts";
import { addBudgetLineAction, updateBudgetLineAction, setBankAccessAction } from "@/app/actions/projects";
import { formatEUR, centsToInput } from "@/lib/money";
import { formatDate, cn } from "@/lib/utils";
import { PROJECT_KINDS, PROPERTY_TYPES, label } from "@/lib/labels";

export const metadata = { title: "Projekt" };

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  const { id } = await params;
  const project = await db.query.projects.findFirst({ where: and(eq(schema.projects.id, id), eq(schema.projects.organizationId, u.org.id)) });
  if (!project) notFound();
  if (!can(u.role, "controlling.view")) return <Alert tone="warn">Für das Baukostencontrolling fehlt Ihnen die Berechtigung.</Alert>;
  const c = await projectControlling(id);
  const t = c.totals;
  const manage = can(u.role, "project.manage");
  const trades = await db.select({ id: schema.trades.id, name: schema.trades.name, parentId: schema.trades.parentId }).from(schema.trades).where(eq(schema.trades.active, true)).orderBy(asc(schema.trades.sortOrder));
  const facility = await db.query.financingFacilities.findFirst({ where: eq(schema.financingFacilities.projectId, id) });
  const bank = facility?.bankOrgId ? await db.query.organizations.findFirst({ where: eq(schema.organizations.id, facility.bankOrgId) }) : null;
  const drawdowns = facility ? await db.select().from(schema.drawdownRequests).where(eq(schema.drawdownRequests.facilityId, facility.id)).orderBy(asc(schema.drawdownRequests.number)) : [];
  const tradeName = (tid: string) => trades.find((x) => x.id === tid)?.name ?? "";
  const budget = t.currentCents || project.budgetCents || 0;
  return (
    <div className="space-y-6">
      <PageHeader title={project.name} subtitle={`${label(PROJECT_KINDS, project.projectKind)} · ${label(PROPERTY_TYPES, project.propertyType)} · ${project.street ?? ""} ${project.postalCode} ${project.city}`}
        breadcrumb={[{ href: "/app/projekte", label: "Projekte" }]} badges={project.isDemo ? <DemoBadge /> : undefined}
        actions={<>
          <LinkButton href={`/app/projekte/${id}/vertrieb`} variant="secondary">Vertrieb & MaBV-Raten</LinkButton>
          <LinkButton href={`/app/neu?projekt=${id}`} variant="secondary">Gewerk ausschreiben</LinkButton>
          <a href={`/api/bankreport/${id}`} className={buttonClass("primary")}><Download className="h-4 w-4" /> Bankreport (Excel)</a>
        </>} />
      <div className="grid grid-cols-2 gap-4 rounded-lg border border-border bg-surface p-4 md:grid-cols-4 xl:grid-cols-8">
        <Stat label="Budget (aktuell)" value={formatEUR(budget, { compact: true })} sub={t.originalCents !== t.currentCents ? `ursprünglich ${formatEUR(t.originalCents, { compact: true })}` : undefined} />
        <Stat label="Vergeben" value={formatEUR(t.awardedCents, { compact: true })} />
        <Stat label="Nachträge genehmigt" value={formatEUR(t.approvedChangeCents, { compact: true })} />
        <Stat label="Nachträge offen" value={formatEUR(t.openChangeCents, { compact: true })} tone={t.openChangeCents ? "warn" : undefined} />
        <Stat label="Prognose" value={formatEUR(t.forecastCents, { compact: true })} tone={t.forecastCents > budget ? "bad" : "ok"} />
        <Stat label="Abweichung" value={`${t.varianceCents > 0 ? "+" : ""}${formatEUR(t.varianceCents, { compact: true })}`} tone={t.varianceCents > 0 ? "bad" : "ok"} sub={budget ? `${((t.varianceCents / budget) * 100).toLocaleString("de-DE", { maximumFractionDigits: 1 })} %` : undefined} />
        <Stat label="Geprüft abgerechnet" value={formatEUR(t.approvedNetCents, { compact: true })} sub={`eingereicht ${formatEUR(t.invoicedNetCents, { compact: true })}`} />
        <Stat label="Bezahlt (brutto)" value={formatEUR(t.paidGrossCents, { compact: true })} sub={`offen ${formatEUR(t.openPayableGrossCents, { compact: true })}`} />
      </div>
      <p className="text-xs text-ink-3">Prognose je Gewerk: vergeben = max(aktueller Auftrag + offene + erwartete Nachträge; geprüft abgerechnet), nicht vergeben = max(Budget; Ausschreibungsschätzung) + erwartete Nachträge. Keine Doppelzählung von Auftrag und Rechnungen.</p>
      <Panel title="Budget und Prognose je Gewerk"><BudgetChart data={c.rows.map((r) => ({ label: r.label, budget: r.currentCents, forecast: r.forecastCents, approved: r.approvedNetCents }))} /></Panel>
      <Panel title="Kostenübersicht" padded={false}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1100px] text-sm">
            <thead className="bg-subtle text-left text-xs text-ink-2"><tr><th className="px-3 py-2">Gewerk / Budgetzeile</th><th className="px-3 py-2 text-right">Budget urspr.</th><th className="px-3 py-2 text-right">Budget aktuell</th><th className="px-3 py-2 text-right">Vergeben</th><th className="px-3 py-2 text-right">Nachträge gen.</th><th className="px-3 py-2 text-right">offen</th><th className="px-3 py-2 text-right">erwartet</th><th className="px-3 py-2 text-right">Prognose</th><th className="px-3 py-2 text-right">Abweichung</th><th className="px-3 py-2 text-right">geprüft abger.</th><th className="px-3 py-2 text-right">bezahlt</th></tr></thead>
            <tbody className="divide-y divide-border">
              {c.rows.map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="px-3 py-2"><b className="font-medium">{r.label}</b>{r.costGroupCode && <span className="ml-1 text-xs text-ink-3">KG {r.costGroupCode}</span>}
                    <span className="block text-xs text-ink-3">{r.contractsInfo.length ? r.contractsInfo.map((ci, i) => <span key={ci.id}>{i > 0 && ", "}<Link className="text-brand hover:underline" href={`/app/auftraege/${ci.id}`}>{ci.number}</Link> {ci.contractor}</span>) : r.tenderEstimateCents ? `Ausschreibung läuft (Schätzung ${formatEUR(r.tenderEstimateCents, { compact: true })})` : "nicht vergeben"}</span>
                    {manage && !r.id.startsWith("c-") && (
                      <details className="mt-1"><summary className="cursor-pointer text-xs text-brand">Budget anpassen</summary>
                        <ActionForm action={updateBudgetLineAction.bind(null, r.id)} className="mt-2 grid max-w-md grid-cols-2 gap-2">
                          <label className="text-xs">Budget aktuell (€)<Input name="current" defaultValue={centsToInput(r.currentCents)} inputMode="decimal" /></label>
                          <label className="text-xs">Erwartete Nachträge (€)<Input name="expected" defaultValue={centsToInput(r.expectedChangeCents)} inputMode="decimal" /></label>
                          <label className="col-span-2 text-xs">Anmerkung (Protokoll)<Input name="note" /></label>
                          <SubmitButton size="sm">Speichern</SubmitButton>
                        </ActionForm>
                      </details>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-ink-3">{formatEUR(r.originalCents)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatEUR(r.currentCents)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.awarded ? formatEUR(r.awardedCents) : "–"}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatEUR(r.approvedChangeCents)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.openChangeCents ? formatEUR(r.openChangeCents) : "–"}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.expectedChangeCents ? formatEUR(r.expectedChangeCents) : "–"}</td>
                  <td className="px-3 py-2 text-right font-medium tabular-nums">{formatEUR(r.forecastCents)}</td>
                  <td className={cn("px-3 py-2 text-right tabular-nums", r.varianceCents > 0 ? "text-bad" : r.varianceCents < 0 ? "text-ok" : "")}>{r.varianceCents > 0 ? "+" : ""}{formatEUR(r.varianceCents)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatEUR(r.approvedNetCents)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatEUR(r.paidGrossCents)}</td>
                </tr>
              ))}
              <tr className="bg-bg font-semibold"><td className="px-3 py-2">Summe</td><td className="px-3 py-2 text-right tabular-nums">{formatEUR(t.originalCents)}</td><td className="px-3 py-2 text-right tabular-nums">{formatEUR(t.currentCents)}</td><td className="px-3 py-2 text-right tabular-nums">{formatEUR(t.awardedCents)}</td><td className="px-3 py-2 text-right tabular-nums">{formatEUR(t.approvedChangeCents)}</td><td className="px-3 py-2 text-right tabular-nums">{formatEUR(t.openChangeCents)}</td><td className="px-3 py-2 text-right tabular-nums">{formatEUR(t.expectedChangeCents)}</td><td className="px-3 py-2 text-right tabular-nums">{formatEUR(t.forecastCents)}</td><td className="px-3 py-2 text-right tabular-nums">{formatEUR(t.varianceCents)}</td><td className="px-3 py-2 text-right tabular-nums">{formatEUR(t.approvedNetCents)}</td><td className="px-3 py-2 text-right tabular-nums">{formatEUR(t.paidGrossCents)}</td></tr>
            </tbody>
          </table>
        </div>
        {manage && (
          <ActionForm action={addBudgetLineAction.bind(null, id)} resetOnSuccess className="grid gap-2 border-t border-border p-4 md:grid-cols-5">
            <label className="text-xs md:col-span-2">Neue Budgetzeile<Input name="label" required placeholder="z. B. Trockenbau" /></label>
            <label className="text-xs">Gewerk (für Zuordnung)<Select name="tradeId"><option value="">–</option>{trades.filter((x) => !x.parentId).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></label>
            <label className="text-xs">Budget netto (€)<Input name="amount" inputMode="decimal" required /></label>
            <div className="flex items-end"><SubmitButton size="sm" variant="secondary">Hinzufügen</SubmitButton></div>
          </ActionForm>
        )}
      </Panel>
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title={`Ausschreibungen (${c.tenders.length})`} padded={false}>
          <ul className="divide-y divide-border text-sm">{c.tenders.map((x) => <li key={x.id} className="flex items-center justify-between gap-2 px-4 py-2"><Link href={`/app/ausschreibungen/${x.id}`} className="text-brand hover:underline">{x.title}</Link><span className="flex items-center gap-2 text-xs text-ink-3">{tradeName(x.tradeId)}<StatusBadge status={x.status} /></span></li>)}{!c.tenders.length && <li className="px-4 py-3 text-ink-3">Keine.</li>}</ul>
        </Panel>
        <Panel title={`Nachträge (${c.changeOrders.length})`} padded={false}>
          <ul className="divide-y divide-border text-sm">{c.changeOrders.map((co) => <li key={co.id} className="flex items-center justify-between gap-2 px-4 py-2"><Link href={`/app/auftraege/${co.contractId}`} className="min-w-0 truncate text-brand hover:underline">{co.contract} N{co.number}: {co.title}</Link><span className="flex shrink-0 items-center gap-2 tabular-nums">{formatEUR(co.netCents)}<StatusBadge status={co.status} /></span></li>)}{!c.changeOrders.length && <li className="px-4 py-3 text-ink-3">Keine.</li>}</ul>
        </Panel>
        <Panel title="Liquidität (Zahlungen und Fälligkeiten)">{c.cashflow.length ? <CashflowChart data={c.cashflow} /> : <p className="text-sm text-ink-3">Noch keine Zahlungen oder Fälligkeiten.</p>}</Panel>
        <Panel title="Finanzierung">
          {facility ? (
            <div className="space-y-3 text-sm">
              <p><b>{facility.name}</b> · {bank?.name}</p>
              <div className="grid grid-cols-3 gap-2"><Stat label="Eigenkapital" value={formatEUR(facility.equityCents, { compact: true })} /><Stat label="Darlehen" value={formatEUR(facility.loanCents, { compact: true })} /><Stat label="Abgerufen" value={formatEUR(facility.drawnCents, { compact: true })} /></div>
              <div className="flex flex-wrap items-center gap-2">Bankzugriff: {facility.bankAccessGranted ? <Badge tone="ok">freigegeben</Badge> : <Badge>nicht freigegeben</Badge>}
                {can(u.role, "financing.manage") && <ActionButton action={setBankAccessAction.bind(null, facility.id, !facility.bankAccessGranted)} confirm={facility.bankAccessGranted ? "Bankzugriff entziehen?" : `${bank?.name} Lesezugriff auf Kosten, geprüfte Rechnungen und Nachträge geben?`}>{facility.bankAccessGranted ? "Zugriff entziehen" : "Zugriff freigeben"}</ActionButton>}</div>
              {drawdowns.length > 0 && <ul className="space-y-1">{drawdowns.map((dd) => <li key={dd.id} className="flex justify-between"><span>Mittelabruf {dd.number} · {formatDate(dd.submittedAt)}</span><span className="tabular-nums">{formatEUR(dd.amountCents)} <StatusBadge status={dd.status} /></span></li>)}</ul>}
              <p className="text-xs text-ink-3">Neue Mittelabrufe aus geprüften Rechnungen erstellen: <Badge>noch nicht verfügbar</Badge></p>
            </div>
          ) : <p className="text-sm text-ink-3">Keine Finanzierung hinterlegt. Anlage von Finanzierungen: <Badge>noch nicht verfügbar</Badge></p>}
        </Panel>
      </div>
    </div>
  );
}
