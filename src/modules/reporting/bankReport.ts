import { BRAND } from "@/lib/brand";
import ExcelJS from "exceljs";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { projectControlling } from "@/modules/controlling/service";

const eur = (c: number) => Math.round(c) / 100;

export async function bankReportData(projectId: string) {
  const ctl = await projectControlling(projectId);
  const facility = await db.query.financingFacilities.findFirst({ where: eq(schema.financingFacilities.projectId, projectId) });
  const approvedInvoices = ctl.invoices.filter((i) => ["commercially_approved", "payment_released", "partially_paid", "paid"].includes(i.status));
  const issuers = approvedInvoices.length ? await db.select().from(schema.organizations).where(inArray(schema.organizations.id, approvedInvoices.map((i) => i.issuerOrgId))) : [];
  const drawdowns = facility ? await db.select().from(schema.drawdownRequests).where(eq(schema.drawdownRequests.facilityId, facility.id)) : [];
  const latestProgress = ctl.progress.at(-1)?.percentComplete ?? null;
  return { ...ctl, facility, approvedInvoices: approvedInvoices.map((i) => ({ ...i, issuer: issuers.find((o) => o.id === i.issuerOrgId)?.name ?? "" })), drawdowns, latestProgress, generatedAt: new Date() };
}

/** Excel-Export des Bankreports (Mittelverwendung, Kosten, Nachträge, Rechnungen). */
export async function bankReportXlsx(projectId: string): Promise<Buffer> {
  const d = await bankReportData(projectId);
  const wb = new ExcelJS.Workbook();
  wb.creator = BRAND.name;
  wb.created = new Date();
  const money = '#,##0.00 "€"';

  const s1 = wb.addWorksheet("Übersicht");
  s1.columns = [{ width: 42 }, { width: 22 }];
  s1.addRow([`Baukostenbericht – ${d.project.name}`]).font = { bold: true, size: 14 };
  s1.addRow([`${d.project.postalCode} ${d.project.city}`]);
  s1.addRow([`Erstellt am ${d.generatedAt.toLocaleDateString("de-DE")}${d.project.isDemo ? " · DEMODATEN" : ""}`]);
  s1.addRow([]);
  const kv: [string, number | string | null][] = [
    ["Ursprüngliches Budget (netto)", eur(d.totals.originalCents)],
    ["Aktuelles Budget (netto)", eur(d.totals.currentCents)],
    ["Beauftragt (netto)", eur(d.totals.awardedCents)],
    ["Genehmigte Nachträge", eur(d.totals.approvedChangeCents)],
    ["Offene Nachträge (Risiko)", eur(d.totals.openChangeCents)],
    ["Noch nicht vergeben", eur(d.totals.unawardedCents)],
    ["Geprüft abgerechnet (netto, kumuliert)", eur(d.totals.approvedNetCents)],
    ["Bezahlt (brutto)", eur(d.totals.paidGrossCents)],
    ["Prognostizierte Gesamtkosten", eur(d.totals.forecastCents)],
    ["Abweichung zum Budget", eur(d.totals.varianceCents)],
    ["Baufortschritt (letzte Meldung)", d.latestProgress != null ? `${d.latestProgress} %` : "–"],
  ];
  if (d.facility) kv.push(["Eigenkapital", eur(d.facility.equityCents)], ["Darlehen", eur(d.facility.loanCents)], ["Bereits abgerufen", eur(d.facility.drawnCents)], ["Verbleibendes Darlehen", eur(d.facility.loanCents - d.facility.drawnCents)]);
  for (const [k, v] of kv) { const r = s1.addRow([k, v]); if (typeof v === "number") r.getCell(2).numFmt = money; }
  s1.addRow([]);
  s1.addRow(["Hinweis: Die Bank entscheidet selbst über die Anerkennung der Unterlagen und die Auszahlung."]).font = { italic: true };

  const s2 = wb.addWorksheet("Kosten nach Gewerk");
  s2.columns = [
    { header: "Gewerk / Budgetzeile", width: 34 }, { header: "Budget", width: 16 }, { header: "Beauftragt", width: 16 }, { header: "Gen. Nachträge", width: 16 },
    { header: "Offene Nachträge", width: 16 }, { header: "Geprüft abgerechnet", width: 18 }, { header: "Bezahlt (brutto)", width: 16 }, { header: "Prognose", width: 16 }, { header: "Abweichung", width: 16 },
  ];
  for (const r of d.rows) s2.addRow([r.label, eur(r.currentCents), eur(r.awardedCents), eur(r.approvedChangeCents), eur(r.openChangeCents), eur(r.approvedNetCents), eur(r.paidGrossCents), eur(r.forecastCents), eur(r.varianceCents)]);
  const t = d.totals;
  s2.addRow(["Summe", eur(t.currentCents), eur(t.awardedCents), eur(t.approvedChangeCents), eur(t.openChangeCents), eur(t.approvedNetCents), eur(t.paidGrossCents), eur(t.forecastCents), eur(t.varianceCents)]).font = { bold: true };
  s2.getRow(1).font = { bold: true };
  for (let c = 2; c <= 9; c++) s2.getColumn(c).numFmt = money;

  const s3 = wb.addWorksheet("Geprüfte Rechnungen");
  s3.columns = [{ header: "Rechnung", width: 18 }, { header: "Aussteller", width: 30 }, { header: "Art", width: 12 }, { header: "Leistungszeitraum", width: 24 }, { header: "Netto", width: 16 }, { header: "USt", width: 14 }, { header: "Brutto", width: 16 }, { header: "Bezahlt", width: 16 }, { header: "Status", width: 22 }];
  for (const i of d.approvedInvoices) s3.addRow([i.number, i.issuer, i.type === "final" ? "Schluss" : `${i.sequenceNo}. AR`, `${i.servicePeriodStart ?? ""} – ${i.servicePeriodEnd ?? ""}`, eur(i.periodNetCents), eur(i.vatCents), eur(i.grossCents), eur(i.paidCents), i.status]);
  s3.getRow(1).font = { bold: true };
  for (const c of [5, 6, 7, 8]) s3.getColumn(c).numFmt = money;

  const s4 = wb.addWorksheet("Nachträge");
  s4.columns = [{ header: "Auftrag", width: 16 }, { header: "Nr.", width: 6 }, { header: "Titel", width: 40 }, { header: "Unternehmen", width: 28 }, { header: "Netto", width: 16 }, { header: "Status", width: 14 }];
  for (const co of d.changeOrders) s4.addRow([co.contract, `N${co.number}`, co.title, co.contractor, eur(co.netCents), co.status]);
  s4.getRow(1).font = { bold: true };
  s4.getColumn(5).numFmt = money;

  const s5 = wb.addWorksheet("Liquidität");
  s5.columns = [{ header: "Monat", width: 12 }, { header: "Bezahlt", width: 16 }, { header: "Fällig (offen)", width: 16 }];
  for (const m of d.cashflow) s5.addRow([m.month, eur(m.paid), eur(m.due)]);
  s5.getRow(1).font = { bold: true };
  for (const c of [2, 3]) s5.getColumn(c).numFmt = money;

  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function bankCanView(bankOrgId: string, projectId: string) {
  const f = await db.query.financingFacilities.findFirst({ where: and(eq(schema.financingFacilities.projectId, projectId), eq(schema.financingFacilities.bankOrgId, bankOrgId), eq(schema.financingFacilities.bankAccessGranted, true)) });
  return !!f;
}
