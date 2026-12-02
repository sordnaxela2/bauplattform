import Link from "next/link";
import { notFound } from "next/navigation";
import { Download, Printer } from "lucide-react";
import { requireUser } from "@/lib/authz";
import { can } from "@/lib/permissions";
import { AppError } from "@/lib/errors";
import { salesOverview } from "@/modules/sales/service";
import { prerequisiteGaps, requestAmount, validatePlan, CONSUMER_SECURITY_BP } from "@/modules/sales/mabv";
import { Alert, Badge, DemoBadge, EmptyState, Input, PageHeader, Panel, Select, Stat, Textarea, buttonClass } from "@/components/ui";
import { ActionButton, ActionForm, SubmitButton } from "@/components/forms";
import {
  cancelBuyerRequestAction, createMabvPlanAction, issueInstallmentAction, recordBuyerPaymentAction, resetMilestoneAction,
  saveUnitAction, setMilestoneAction, setPrerequisitesAction, updateGroupingAction,
} from "@/app/actions/sales";
import { centsToInput, formatEUR } from "@/lib/money";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Vertrieb & MaBV-Raten" };

const STATUS = { available: ["frei", "neutral"], reserved: ["reserviert", "warn"], sold: ["verkauft", "ok"] } as const;
const REQ_STATUS = { issued: ["offen", "warn"], partially_paid: ["teilbezahlt", "warn"], paid: ["bezahlt", "ok"], cancelled: ["storniert", "neutral"] } as const;
const pct = (bp: number) => `${(bp / 100).toLocaleString("de-DE", { maximumFractionDigits: 2 })} %`;

type Unit = Awaited<ReturnType<typeof salesOverview>>["units"][number];

function UnitFields({ u }: { u?: Unit }) {
  return (
    <div className="grid gap-3 md:grid-cols-4">
      <label className="text-xs">Bezeichnung*<Input name="label" defaultValue={u?.label} placeholder="WE 03" required /></label>
      <label className="text-xs">Art<Select name="unitType" defaultValue={u?.unitType ?? "wohnung"}><option value="wohnung">Wohnung</option><option value="gewerbe">Gewerbe</option><option value="stellplatz">Stellplatz / TG</option><option value="sonstiges">Sonstiges</option></Select></label>
      <label className="text-xs">Geschoss<Input name="floor" defaultValue={u?.floor ?? ""} placeholder="1. OG" /></label>
      <label className="text-xs">Status<Select name="status" defaultValue={u?.status ?? "available"}><option value="available">frei</option><option value="reserved">reserviert</option><option value="sold">verkauft (beurkundet)</option></Select></label>
      <label className="text-xs">Wohnfläche (m²)<Input name="areaM2" defaultValue={u?.areaM2 ?? ""} inputMode="decimal" /></label>
      <label className="text-xs">Zimmer<Input name="rooms" defaultValue={u?.rooms ?? ""} inputMode="decimal" /></label>
      <label className="text-xs">Listenpreis (€)<Input name="listPrice" defaultValue={centsToInput(u?.listPriceCents)} inputMode="decimal" /></label>
      <label className="text-xs">Kaufpreis lt. KV (€)<Input name="purchasePrice" defaultValue={centsToInput(u?.purchasePriceCents)} inputMode="decimal" /></label>
      <label className="text-xs md:col-span-2">Käufer<Input name="buyerName" defaultValue={u?.buyerName ?? ""} placeholder="Vor- und Nachname, bei mehreren durch „und“" /></label>
      <label className="text-xs">E-Mail Käufer<Input name="buyerEmail" type="email" defaultValue={u?.buyerEmail ?? ""} /></label>
      <label className="text-xs">Käufer ist<Select name="buyerIsConsumer" defaultValue={u && !u.buyerIsConsumer ? "0" : "1"}><option value="1">Verbraucher</option><option value="0">Unternehmer</option></Select></label>
      <label className="text-xs md:col-span-2">Anschrift Käufer<Input name="buyerAddress" defaultValue={u?.buyerAddress ?? ""} placeholder="Straße Nr., PLZ Ort" /></label>
      <label className="text-xs">Sicherheit § 650m BGB<Select name="consumerSecurity" defaultValue={u?.consumerSecurity ?? "withhold"}><option value="withhold">5 % Einbehalt von 1. Rate</option><option value="guarantee">Bürgschaft gestellt</option><option value="none">keine (Unternehmer)</option></Select></label>
      <label className="text-xs">Beurkundet am<Input name="contractSignedOn" type="date" defaultValue={u?.contractSignedOn ?? ""} /></label>
      <label className="text-xs">Notar<Input name="notary" defaultValue={u?.notary ?? ""} /></label>
      <label className="text-xs">UR-Nr.<Input name="deedNo" defaultValue={u?.deedNo ?? ""} /></label>
      <label className="text-xs">Auflassungsvormerkung eingetragen<Input name="priorityNoticeOn" type="date" defaultValue={u?.priorityNoticeOn ?? ""} /></label>
      <label className="text-xs md:col-span-4">Notiz (z. B. Sonderwünsche)<Textarea name="note" defaultValue={u?.note ?? ""} className="min-h-[56px]" /></label>
    </div>
  );
}

export default async function SalesPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  const { id } = await params;
  let ov;
  try { ov = await salesOverview({ userId: u.id, orgId: u.org.id, role: u.role }, id); } catch (e) { if (e instanceof AppError) notFound(); throw e; }
  const { project, units, milestones, installments, requests } = ov;
  const manage = can(u.role, "sales.manage");
  const today = new Date().toISOString().slice(0, 10);
  const sold = units.filter((x) => x.status === "sold");
  const volume = sold.reduce((a, x) => a + (x.purchasePriceCents ?? 0), 0);
  const active = requests.filter((r) => r.status !== "cancelled");
  const requested = active.reduce((a, r) => a + r.amountCents, 0);
  const paid = active.reduce((a, r) => a + r.paidCents, 0);
  const overdue = active.filter((r) => r.status !== "paid" && r.dueOn < today);
  const planErrors = milestones.length ? validatePlan(milestones) : [];
  const firstNo = installments[0]?.no ?? 1, lastNo = installments.at(-1)?.no ?? 7;
  const unitById = new Map(units.map((x) => [x.id, x]));

  return (
    <div className="space-y-6">
      <PageHeader title="Vertrieb & MaBV-Raten" subtitle={`${project.name} · ${project.postalCode} ${project.city}`}
        breadcrumb={[{ href: "/app/projekte", label: "Projekte" }, { href: `/app/projekte/${id}`, label: project.name }]}
        badges={project.isDemo ? <DemoBadge /> : undefined}
        actions={<a href={`/api/vertrieb/${id}`} className={buttonClass("secondary")}><Download className="h-4 w-4" /> Käuferliste & Raten (Excel)</a>} />

      <div className="grid grid-cols-2 gap-4 rounded-lg border border-border bg-surface p-4 md:grid-cols-6">
        <Stat label="Einheiten" value={units.length} sub={`${sold.length} verkauft · ${units.filter((x) => x.status === "reserved").length} reserviert`} />
        <Stat label="Verkaufsvolumen" value={formatEUR(volume, { compact: true })} />
        <Stat label="Bautenstand" value={pct(milestones.filter((m) => m.reachedOn).reduce((a, m) => a + m.shareBp, 0))} sub="nach MaBV-Anteilen" />
        <Stat label="Angefordert" value={formatEUR(requested, { compact: true })} />
        <Stat label="Eingegangen" value={formatEUR(paid, { compact: true })} sub={`offen ${formatEUR(requested - paid, { compact: true })}`} />
        <Stat label="Überfällig" value={overdue.length} tone={overdue.length ? "bad" : "ok"} sub={overdue.length ? formatEUR(overdue.reduce((a, r) => a + r.amountCents - r.paidCents, 0)) : undefined} />
      </div>

      <Alert tone="info">Die Plattform verschickt keine Schreiben und zieht kein Geld ein. Zahlungsaufforderungen werden als druckbares Schreiben erzeugt, Zahlungseingänge erfassen Sie manuell. MaBV-Sätze sind Höchstsätze; maßgeblich ist der Ratenplan im notariellen Kaufvertrag. Keine Rechtsberatung.</Alert>

      <Panel title="Voraussetzungen nach § 3 Abs. 1 MaBV (Projekt)">
        <div className="grid gap-4 md:grid-cols-[1fr_1fr]">
          <ul className="space-y-1 text-sm">
            <li>{project.buildingPermitOn ? "✓" : "○"} Baugenehmigung bzw. Bestätigung nach Nr. 4 {project.buildingPermitOn && <span className="text-ink-3">vom {formatDate(project.buildingPermitOn)} (Raten frühestens 1 Monat nach Zugang beim Käufer)</span>}</li>
            <li>{project.encumbranceReleaseOn ? "✓" : "○"} Lastenfreistellung gesichert (Freistellungserklärung der Globalgläubigerin) {project.encumbranceReleaseOn && <span className="text-ink-3">am {formatDate(project.encumbranceReleaseOn)}</span>}</li>
            <li className="text-ink-3">Je Einheit zusätzlich: wirksamer Kaufvertrag (Notarbestätigung) und eingetragene Auflassungsvormerkung – siehe Einheiten.</li>
          </ul>
          {manage && (
            <ActionForm action={setPrerequisitesAction.bind(null, id)} className="grid grid-cols-2 gap-2">
              <label className="text-xs">Baugenehmigung vom<Input type="date" name="buildingPermitOn" defaultValue={project.buildingPermitOn ?? ""} /></label>
              <label className="text-xs">Lastenfreistellung gesichert am<Input type="date" name="encumbranceReleaseOn" defaultValue={project.encumbranceReleaseOn ?? ""} /></label>
              <SubmitButton size="sm">Speichern</SubmitButton>
            </ActionForm>
          )}
        </div>
      </Panel>

      <Panel title="Ratenplan und Bautenstand (§ 3 Abs. 2 MaBV)" padded={!milestones.length}>
        {!milestones.length ? (
          <EmptyState title="Noch kein Ratenplan" action={manage ? <ActionButton variant="primary" size="md" action={createMabvPlanAction.bind(null, id)}>Ratenplan nach MaBV anlegen (13 Bauabschnitte, 7 Raten)</ActionButton> : undefined}>
            Der Plan enthält die Bauabschnitte mit den Höchstsätzen der MaBV, gebündelt in sieben Raten. Die Bündelung können Sie anschließend an Ihren Kaufvertrag anpassen.
          </EmptyState>
        ) : (
          <>
            {planErrors.length > 0 && <div className="p-3"><Alert tone="bad">{planErrors.join(" ")}</Alert></div>}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm">
                <thead className="bg-subtle text-left text-xs text-ink-2"><tr><th className="px-3 py-2">Rate</th><th className="px-3 py-2">Bauabschnitt</th><th className="px-3 py-2 text-right">Anteil</th><th className="px-3 py-2">erreicht</th><th className="px-3 py-2 text-right">Summe verkaufte Einheiten</th><th className="px-3 py-2">Zahlungsaufforderung</th></tr></thead>
                <tbody className="divide-y divide-border">
                  {installments.map((inst) => {
                    const ms = milestones.filter((m) => m.installmentNo === inst.no);
                    const issuedCount = active.filter((r) => r.installmentNo === inst.no).length;
                    const sum = sold.reduce((a, x) => a + (x.purchasePriceCents ? requestAmount({ priceCents: x.purchasePriceCents, inst, firstNo, lastNo, consumer: x.buyerIsConsumer, security: x.consumerSecurity as "withhold" }).amountCents : 0), 0);
                    return ms.map((m, i) => (
                      <tr key={m.id} className="align-top">
                        {i === 0 && <td rowSpan={ms.length} className="px-3 py-2 font-semibold">{inst.no}<span className="block text-xs font-normal text-ink-3">{pct(inst.shareBp)} · kum. {pct(inst.cumulativeBp)}</span></td>}
                        <td className="px-3 py-2">{m.label}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{pct(m.shareBp)}</td>
                        <td className="px-3 py-2">
                          {m.reachedOn ? (
                            <span className="flex flex-wrap items-center gap-2"><Badge tone="ok">{formatDate(m.reachedOn)}</Badge><span className="text-xs text-ink-3">{m.confirmedBy}</span>
                              {manage && !issuedCount && <ActionButton variant="ghost" action={resetMilestoneAction.bind(null, m.id)}>zurücksetzen</ActionButton>}</span>
                          ) : manage ? (
                            <details><summary className="cursor-pointer text-xs text-brand">als erreicht melden</summary>
                              <ActionForm action={setMilestoneAction.bind(null, m.id)} className="mt-1 flex flex-wrap items-end gap-1">
                                <Input type="date" name="reachedOn" defaultValue={today} max={today} className="h-8 w-36" />
                                <Input name="confirmedBy" placeholder="bestätigt von (Bauleitung)" className="h-8 w-44" />
                                <SubmitButton size="sm" variant="secondary">bestätigen</SubmitButton>
                              </ActionForm>
                            </details>
                          ) : <span className="text-ink-3">offen</span>}
                        </td>
                        {i === 0 && <td rowSpan={ms.length} className="px-3 py-2 text-right tabular-nums">{formatEUR(sum)}</td>}
                        {i === 0 && (
                          <td rowSpan={ms.length} className="px-3 py-2">
                            {issuedCount > 0 && <span className="mb-1 block text-xs text-ok">{issuedCount} von {sold.length} erstellt</span>}
                            {manage && inst.reached && issuedCount < sold.length && !planErrors.length ? (
                              <ActionForm action={issueInstallmentAction.bind(null, id, inst.no)} className="flex flex-wrap items-end gap-1">
                                <label className="text-[11px] text-ink-3">Datum<Input type="date" name="issuedOn" defaultValue={today} className="h-8 w-36" /></label>
                                <label className="text-[11px] text-ink-3">Ziel (Tage)<Input name="dueDays" defaultValue="14" inputMode="numeric" className="h-8 w-16" /></label>
                                <SubmitButton size="sm">Anfordern</SubmitButton>
                              </ActionForm>
                            ) : !inst.reached ? <span className="text-xs text-ink-3">fällig, wenn alle Abschnitte erreicht</span> : null}
                          </td>
                        )}
                      </tr>
                    ));
                  })}
                </tbody>
              </table>
            </div>
            {manage && !requests.length && (
              <details className="border-t border-border p-3"><summary className="cursor-pointer text-sm text-brand">Bündelung an den Kaufvertrag anpassen</summary>
                <ActionForm action={updateGroupingAction.bind(null, id)} className="mt-3 grid gap-2 md:grid-cols-2">
                  {milestones.map((m) => (
                    <label key={m.id} className="flex items-center justify-between gap-2 text-sm"><span>{m.label} <span className="text-ink-3">({pct(m.shareBp)})</span></span>
                      <Select name={`g_${m.id}`} defaultValue={String(m.installmentNo)} className="h-8 w-24">{[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>Rate {n}</option>)}</Select></label>
                  ))}
                  <div className="md:col-span-2"><SubmitButton size="sm">Bündelung speichern</SubmitButton></div>
                </ActionForm>
              </details>
            )}
          </>
        )}
      </Panel>

      <Panel title={`Einheiten und Käufer (${units.length})`} padded={false}>
        {units.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] text-sm">
              <thead className="bg-subtle text-left text-xs text-ink-2"><tr><th className="px-3 py-2">Einheit</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Käufer</th><th className="px-3 py-2 text-right">Kaufpreis</th><th className="px-3 py-2">KV / AV</th><th className="px-3 py-2">MaBV-Voraussetzungen</th><th className="px-3 py-2 text-right">angefordert</th><th className="px-3 py-2 text-right">bezahlt</th></tr></thead>
              <tbody className="divide-y divide-border">
                {units.map((x) => {
                  const rs = active.filter((r) => r.unitId === x.id);
                  const gaps = x.status === "sold" ? prerequisiteGaps(project, x, today) : [];
                  return (
                    <tr key={x.id} className="align-top">
                      <td className="px-3 py-2"><b className="font-medium">{x.label}</b><span className="block text-xs text-ink-3">{[x.floor, x.areaM2 && `${Number(x.areaM2).toLocaleString("de-DE")} m²`, x.rooms && `${Number(x.rooms).toLocaleString("de-DE")} Zi.`].filter(Boolean).join(" · ")}</span>
                        {manage && (
                          <details className="mt-1"><summary className="cursor-pointer text-xs text-brand">bearbeiten</summary>
                            <ActionForm action={saveUnitAction.bind(null, id, x.id)} className="mt-2 w-[min(90vw,900px)] rounded-md border border-border bg-subtle p-3"><UnitFields u={x} /><div className="mt-3"><SubmitButton size="sm">Speichern</SubmitButton></div></ActionForm>
                          </details>
                        )}
                      </td>
                      <td className="px-3 py-2"><Badge tone={STATUS[x.status][1]}>{STATUS[x.status][0]}</Badge></td>
                      <td className="px-3 py-2">{x.buyerName ?? "–"}{x.buyerName && <span className="block text-xs text-ink-3">{x.buyerIsConsumer ? "Verbraucher" : "Unternehmer"}{x.buyerIsConsumer && ` · Sicherheit: ${x.consumerSecurity === "withhold" ? `${pct(CONSUMER_SECURITY_BP)} Einbehalt` : x.consumerSecurity === "guarantee" ? "Bürgschaft" : "keine"}`}</span>}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{x.purchasePriceCents ? formatEUR(x.purchasePriceCents) : x.listPriceCents ? <span className="text-ink-3">Liste {formatEUR(x.listPriceCents)}</span> : "–"}</td>
                      <td className="px-3 py-2 text-xs">{x.contractSignedOn ? `KV ${formatDate(x.contractSignedOn)}` : "–"}{x.deedNo && <span className="block text-ink-3">UR-Nr. {x.deedNo}</span>}{x.priorityNoticeOn && <span className="block">AV {formatDate(x.priorityNoticeOn)}</span>}</td>
                      <td className="px-3 py-2 text-xs">{x.status !== "sold" ? <span className="text-ink-3">–</span> : gaps.length ? <span className="text-warn">{gaps.join("; ")}</span> : <span className="text-ok">erfüllt</span>}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{rs.length ? formatEUR(rs.reduce((a, r) => a + r.amountCents, 0)) : "–"}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{rs.length ? formatEUR(rs.reduce((a, r) => a + r.paidCents, 0)) : "–"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {manage && (
          <details className="border-t border-border p-3" open={!units.length}><summary className="cursor-pointer text-sm font-medium text-brand">+ Einheit anlegen</summary>
            <ActionForm action={saveUnitAction.bind(null, id, null)} resetOnSuccess className="mt-3"><UnitFields /><div className="mt-3"><SubmitButton size="sm">Einheit anlegen</SubmitButton></div></ActionForm>
          </details>
        )}
      </Panel>

      <Panel title={`Zahlungsaufforderungen an Käufer (${requests.length})`} padded={false}>
        {!requests.length ? <p className="p-4 text-sm text-ink-3">Noch keine Zahlungsaufforderungen. Sobald alle Bauabschnitte einer Rate als erreicht bestätigt sind, können Sie die Rate oben anfordern.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] text-sm">
              <thead className="bg-subtle text-left text-xs text-ink-2"><tr><th className="px-3 py-2">Nr.</th><th className="px-3 py-2">Einheit / Käufer</th><th className="px-3 py-2">Rate</th><th className="px-3 py-2 text-right">Rate lt. Plan</th><th className="px-3 py-2 text-right">Sicherheit</th><th className="px-3 py-2 text-right">angefordert</th><th className="px-3 py-2">fällig</th><th className="px-3 py-2">Status</th><th className="px-3 py-2"></th></tr></thead>
              <tbody className="divide-y divide-border">
                {requests.map((r) => {
                  const unit = unitById.get(r.unitId)!;
                  const late = r.status !== "paid" && r.dueOn < today;
                  return (
                    <tr key={r.id} className="align-top">
                      <td className="px-3 py-2 font-mono text-xs">{r.number}<span className="block text-ink-3">{formatDate(r.issuedOn)}</span></td>
                      <td className="px-3 py-2">{unit.label}<span className="block text-xs text-ink-3">{unit.buyerName}</span></td>
                      <td className="px-3 py-2">{r.installmentNo} <span className="text-xs text-ink-3">({pct(r.shareBp)})</span></td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatEUR(r.grossCents)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{r.securityWithheldCents > 0 ? `− ${formatEUR(r.securityWithheldCents)}` : r.securityWithheldCents < 0 ? `+ ${formatEUR(-r.securityWithheldCents)}` : "–"}</td>
                      <td className="px-3 py-2 text-right font-medium tabular-nums">{formatEUR(r.amountCents)}{r.paidCents > 0 && r.status !== "paid" && <span className="block text-xs text-ink-3">bezahlt {formatEUR(r.paidCents)}</span>}</td>
                      <td className={`px-3 py-2 ${late ? "text-bad" : ""}`}>{formatDate(r.dueOn)}{late && <span className="block text-xs">überfällig</span>}</td>
                      <td className="px-3 py-2"><Badge tone={REQ_STATUS[r.status][1]}>{REQ_STATUS[r.status][0]}</Badge>{r.lastPaidOn && <span className="block text-xs text-ink-3">{formatDate(r.lastPaidOn)}</span>}</td>
                      <td className="px-3 py-2">
                        <div className="flex flex-col items-start gap-1">
                          <Link href={`/app/vertrieb/aufforderung/${r.id}`} className="inline-flex items-center gap-1 text-xs text-brand hover:underline"><Printer className="h-3.5 w-3.5" /> Schreiben</Link>
                          {manage && r.status !== "paid" && r.status !== "cancelled" && (
                            <details><summary className="cursor-pointer text-xs text-brand">Zahlung erfassen</summary>
                              <ActionForm action={recordBuyerPaymentAction.bind(null, r.id)} className="mt-1 flex flex-wrap items-end gap-1">
                                <Input name="amount" defaultValue={centsToInput(r.amountCents - r.paidCents)} inputMode="decimal" className="h-8 w-28" />
                                <Input type="date" name="paidOn" defaultValue={today} className="h-8 w-36" />
                                <SubmitButton size="sm">Erfassen</SubmitButton>
                              </ActionForm>
                            </details>
                          )}
                          {manage && r.paidCents === 0 && r.status !== "cancelled" && <ActionButton variant="ghost" confirm="Zahlungsaufforderung löschen?" action={cancelBuyerRequestAction.bind(null, r.id)}>löschen</ActionButton>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
