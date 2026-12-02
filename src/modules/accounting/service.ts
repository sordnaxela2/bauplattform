import "server-only";
import { createHash } from "node:crypto";
import ExcelJS from "exceljs";
import { and, asc, desc, eq, gte, inArray, lte, max } from "drizzle-orm";
import { db, schema, type Tx } from "@/db";
import { assertCan, type Actor } from "@/lib/actor";
import { can } from "@/lib/permissions";
import { audit } from "@/lib/audit";
import { invalid } from "@/lib/errors";
import { slugify } from "@/lib/utils";
import { withholdingCheck } from "@/modules/invoices/service";
import { BU_VORSTEUER, DEFAULT_ACCOUNTS, buildBuchungsstapel, toCp1252, ttmmjj, type Chart, type DatevRow } from "./datev";
import { buildPain001, ibanValid, type SepaTx } from "./sepa";

const BOOKED: (typeof schema.invoiceStatus.enumValues)[number][] = ["submitted", "technically_approved", "commercially_approved", "payment_released", "partially_paid", "paid", "cancelled"];
const sha = (b: string | Uint8Array) => createHash("sha256").update(b).digest("hex");

export async function getAccountingSettings(orgId: string) {
  const s = await db.query.accountingSettings.findFirst({ where: eq(schema.accountingSettings.organizationId, orgId) });
  const chart = (s?.chartOfAccounts ?? "SKR03") as Chart;
  const d = DEFAULT_ACCOUNTS[chart];
  return {
    configured: !!s, chart, consultantNo: s?.consultantNo ?? null, clientNo: s?.clientNo ?? null, accountLength: s?.accountLength ?? 4,
    fiscalYearStartMonth: s?.fiscalYearStartMonth ?? 1, expenseAccount: s?.expenseAccount || d.expense, expenseAccount13b: s?.expenseAccount13b || d.expense13b,
    revenueAccount: s?.revenueAccount || d.revenue, revenueAccount13b: s?.revenueAccount13b || d.revenue13b,
    firstCreditorNo: s?.firstCreditorNo ?? 70001, firstDebtorNo: s?.firstDebtorNo ?? 10001,
  };
}
export type AccountingSettings = Awaited<ReturnType<typeof getAccountingSettings>>;

export async function saveAccountingSettings(actor: Actor, v: Omit<AccountingSettings, "configured">) {
  assertCan(actor, "accounting.export");
  // Beim Wechsel des Kontenrahmens Standardkonten des anderen Rahmens bzw. leere Felder ersetzen
  const other = DEFAULT_ACCOUNTS[v.chart === "SKR03" ? "SKR04" : "SKR03"], def = DEFAULT_ACCOUNTS[v.chart];
  const fix = (val: string, k: keyof typeof def) => (!val || val === other[k] ? def[k] : val);
  v = { ...v, expenseAccount: fix(v.expenseAccount, "expense"), expenseAccount13b: fix(v.expenseAccount13b, "expense13b"), revenueAccount: fix(v.revenueAccount, "revenue"), revenueAccount13b: fix(v.revenueAccount13b, "revenue13b") };
  if (v.consultantNo != null && (v.consultantNo < 1001 || v.consultantNo > 9999999)) throw invalid("Beraternummer: 1001 bis 9999999.");
  if (v.clientNo != null && (v.clientNo < 1 || v.clientNo > 99999)) throw invalid("Mandantennummer: 1 bis 99999.");
  if (v.accountLength < 4 || v.accountLength > 8) throw invalid("Sachkontenlänge: 4 bis 8.");
  for (const a of [v.expenseAccount, v.expenseAccount13b, v.revenueAccount, v.revenueAccount13b]) if (!/^\d{4,8}$/.test(a) || a.length !== v.accountLength) throw invalid(`Konto „${a}“ passt nicht zur Sachkontenlänge ${v.accountLength}.`);
  const minPerson = 10 ** v.accountLength;
  if (v.firstCreditorNo < minPerson || v.firstDebtorNo < minPerson) throw invalid(`Personenkonten müssen mindestens ${v.accountLength + 1}-stellig sein.`);
  const row = { chartOfAccounts: v.chart, consultantNo: v.consultantNo, clientNo: v.clientNo, accountLength: v.accountLength, fiscalYearStartMonth: v.fiscalYearStartMonth,
    expenseAccount: v.expenseAccount, expenseAccount13b: v.expenseAccount13b, revenueAccount: v.revenueAccount, revenueAccount13b: v.revenueAccount13b,
    firstCreditorNo: v.firstCreditorNo, firstDebtorNo: v.firstDebtorNo, updatedAt: new Date() };
  await db.insert(schema.accountingSettings).values({ organizationId: actor.orgId, ...row }).onConflictDoUpdate({ target: schema.accountingSettings.organizationId, set: row });
  await audit(db, { orgId: actor.orgId, userId: actor.userId, action: "accounting.settings_saved", entity: "organization", entityId: actor.orgId });
}

/** Kreditoren-/Debitorennummer je Geschäftspartner, beim ersten Bedarf fortlaufend vergeben. */
async function partnerAccount(tx: Tx, orgId: string, partnerOrgId: string, kind: "creditor" | "debtor", first: number) {
  const ex = await tx.query.partnerAccounts.findFirst({ where: and(eq(schema.partnerAccounts.organizationId, orgId), eq(schema.partnerAccounts.partnerOrgId, partnerOrgId), eq(schema.partnerAccounts.kind, kind)) });
  if (ex) return ex.accountNo;
  const [{ m }] = await tx.select({ m: max(schema.partnerAccounts.accountNo) }).from(schema.partnerAccounts).where(and(eq(schema.partnerAccounts.organizationId, orgId), eq(schema.partnerAccounts.kind, kind)));
  const no = Math.max(first, (m ?? first - 1) + 1);
  await tx.insert(schema.partnerAccounts).values({ organizationId: orgId, partnerOrgId, kind, accountNo: no });
  return no;
}

type Direction = "eingang" | "ausgang";

async function invoicesForPeriod(orgId: string, direction: Direction, from: string, to: string) {
  const side = direction === "eingang" ? schema.invoices.recipientOrgId : schema.invoices.issuerOrgId;
  const rows = await db.select().from(schema.invoices).where(and(eq(side, orgId), inArray(schema.invoices.status, BOOKED), gte(schema.invoices.issueDate, from), lte(schema.invoices.issueDate, to))).orderBy(asc(schema.invoices.issueDate), asc(schema.invoices.number));
  const orgIds = [...new Set(rows.flatMap((r) => [r.issuerOrgId, r.recipientOrgId].filter(Boolean) as string[]))];
  const orgs = orgIds.length ? await db.select().from(schema.organizations).where(inArray(schema.organizations.id, orgIds)) : [];
  const contractIds = [...new Set(rows.map((r) => r.contractId).filter(Boolean) as string[])];
  const ctx = contractIds.length ? await db.select({ id: schema.contracts.id, number: schema.contracts.number, projectId: schema.contracts.projectId, projectName: schema.projects.name, tradeId: schema.tenders.tradeId })
    .from(schema.contracts).innerJoin(schema.projects, eq(schema.projects.id, schema.contracts.projectId)).innerJoin(schema.tenders, eq(schema.tenders.id, schema.contracts.tenderId)).where(inArray(schema.contracts.id, contractIds)) : [];
  const budgets = ctx.length ? await db.select().from(schema.projectBudgets).where(inArray(schema.projectBudgets.projectId, [...new Set(ctx.map((c) => c.projectId))])) : [];
  return rows.map((inv) => {
    const c = ctx.find((x) => x.id === inv.contractId);
    const kg = c ? budgets.find((b) => b.projectId === c.projectId && b.tradeId === c.tradeId)?.costGroupCode ?? "" : "";
    return { inv, issuer: orgs.find((o) => o.id === inv.issuerOrgId)!, recipient: orgs.find((o) => o.id === inv.recipientOrgId) ?? null, contract: c ?? null, kost1: c ? slugify(c.projectName).toUpperCase().replace(/-/g, "").slice(0, 20) : "", kost2: kg };
  });
}

/** DATEV-Buchungsstapel für Eingangs- oder Ausgangsrechnungen eines Zeitraums. */
export async function datevExport(actor: Actor, direction: Direction, from: string, to: string) {
  assertCan(actor, "accounting.export");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) throw invalid("Ungültiger Zeitraum.");
  const st = await getAccountingSettings(actor.orgId);
  if (!st.consultantNo || !st.clientNo) throw invalid("Bitte zuerst Berater- und Mandantennummer hinterlegen.");
  // Ein DATEV-Stapel darf nur Buchungen eines Wirtschaftsjahres enthalten
  const fyStart = (d: string) => { const y = Number(d.slice(0, 4)), m = Number(d.slice(5, 7)); const sy = m >= st.fiscalYearStartMonth ? y : y - 1; return `${sy}-${String(st.fiscalYearStartMonth).padStart(2, "0")}-01`; };
  if (fyStart(from) !== fyStart(to)) throw invalid("Der Zeitraum muss innerhalb eines Wirtschaftsjahres liegen.");
  const list = await invoicesForPeriod(actor.orgId, direction, from, to);
  if (!list.length) throw invalid("Im Zeitraum gibt es keine Rechnungen für den Export.");
  const rows: DatevRow[] = [];
  const warnings: string[] = [];
  await db.transaction(async (tx) => {
    for (const { inv, issuer, recipient, contract, kost1, kost2 } of list) {
      if (!inv.number || !inv.issueDate) continue;
      const partner = direction === "eingang" ? issuer : recipient;
      if (!partner) { warnings.push(`${inv.number}: externer Empfänger ohne Debitorenkonto übersprungen.`); continue; }
      const personNo = await partnerAccount(tx, actor.orgId, partner.id, direction === "eingang" ? "creditor" : "debtor", direction === "eingang" ? st.firstCreditorNo : st.firstDebtorNo);
      const neg = inv.grossCents < 0;
      const bu = inv.reverseCharge13b ? "" : direction === "eingang" ? BU_VORSTEUER[inv.vatBp] ?? "" : "";
      if (!inv.reverseCharge13b && direction === "eingang" && inv.vatBp && !BU_VORSTEUER[inv.vatBp]) warnings.push(`${inv.number}: kein BU-Schlüssel für ${inv.vatBp / 100} % hinterlegt.`);
      const contra = direction === "eingang" ? (inv.reverseCharge13b ? st.expenseAccount13b : st.expenseAccount) : (inv.reverseCharge13b ? st.revenueAccount13b : st.revenueAccount);
      // § 13b: Brutto = Netto; die Steuer bucht das Automatikkonto. Sonst Bruttobetrag mit BU-Schlüssel bzw. Erlös-Automatikkonto.
      const amount = inv.reverseCharge13b ? inv.periodNetCents : inv.grossCents;
      rows.push({
        amountCents: Math.abs(amount), debitCredit: direction === "eingang" ? (neg ? "S" : "H") : (neg ? "H" : "S"), account: String(personNo), contraAccount: contra, buKey: bu,
        docDate: inv.issueDate, docNo: inv.number, docNo2: inv.dueDate ? ttmmjj(inv.dueDate) : "",
        text: `${partner.name}${inv.type === "cancellation" ? " Storno" : ""}`.slice(0, 60), kost1, kost2,
        infos: [["Auftrag", contract?.number ?? ""], ["Leistungszeitraum", inv.servicePeriodStart && inv.servicePeriodEnd ? `${inv.servicePeriodStart} bis ${inv.servicePeriodEnd}` : ""], ...(inv.retentionCents ? [["Einbehalt kum.", (inv.retentionCents / 100).toFixed(2).replace(".", ",")] as [string, string]] : [])],
      });
    }
  });
  const fy = fyStart(from);
  const csv = buildBuchungsstapel({ consultantNo: st.consultantNo, clientNo: st.clientNo, fiscalYearStart: fy, accountLength: st.accountLength, from, to, label: `${direction === "eingang" ? "ER" : "AR"} ${from.slice(0, 7)}`, chart: st.chart, createdAt: new Date() }, rows);
  const bytes = toCp1252(csv);
  const fileName = `EXTF_Buchungsstapel_${direction === "eingang" ? "Eingangsrechnungen" : "Ausgangsrechnungen"}_${from}_${to}.csv`;
  const total = rows.reduce((a, r) => a + (r.debitCredit === (direction === "eingang" ? "H" : "S") ? r.amountCents : -r.amountCents), 0);
  await db.insert(schema.exportBatches).values({ organizationId: actor.orgId, kind: "datev", periodFrom: from, periodTo: to, itemCount: rows.length, totalCents: total, fileName, sha256: sha(bytes), createdById: actor.userId });
  await audit(db, { orgId: actor.orgId, userId: actor.userId, action: "accounting.datev_exported", entity: "organization", entityId: actor.orgId, data: { direction, from, to, rows: rows.length, warnings } });
  return { bytes, fileName, warnings };
}

/** Offene, freigegebene Eingangsrechnungen mit Zahlbetrag (abzgl. ggf. Bauabzugsteuer). */
export async function payablesForSepa(orgId: string) {
  const rows = await db.select({ i: schema.invoices, issuer: schema.organizations, r: schema.paymentRequests }).from(schema.paymentRequests)
    .innerJoin(schema.invoices, eq(schema.invoices.id, schema.paymentRequests.invoiceId)).innerJoin(schema.organizations, eq(schema.organizations.id, schema.invoices.issuerOrgId))
    .where(and(eq(schema.paymentRequests.organizationId, orgId), inArray(schema.invoices.status, ["payment_released", "partially_paid"]))).orderBy(asc(schema.invoices.dueDate));
  const out = [];
  for (const x of rows) {
    const w = await withholdingCheck(x.i);
    const open = x.i.payableCents - x.i.paidCents;
    const withhold = x.i.paidCents === 0 ? (w?.withholdCents ?? 0) : 0;
    out.push({ invoice: x.i, issuer: x.issuer, request: x.r, openCents: open, withholdCents: withhold, transferCents: open - withhold, ibanOk: !!x.issuer.iban && ibanValid(x.issuer.iban) });
  }
  return out;
}

export async function sepaExport(actor: Actor, invoiceIds: string[], executionDate: string) {
  if (!can(actor.role, "invoice.release_payment") && !can(actor.role, "accounting.export")) assertCan(actor, "accounting.export");
  if (!invoiceIds.length) throw invalid("Bitte mindestens eine Rechnung auswählen.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(executionDate)) throw invalid("Ungültiges Ausführungsdatum.");
  const org = (await db.query.organizations.findFirst({ where: eq(schema.organizations.id, actor.orgId) }))!;
  if (!org.iban || !ibanValid(org.iban)) throw invalid("Für den SEPA-Export fehlt eine gültige IBAN im Unternehmensprofil.");
  const all = await payablesForSepa(actor.orgId);
  const sel = all.filter((x) => invoiceIds.includes(x.invoice.id));
  if (sel.length !== invoiceIds.length) throw invalid("Mindestens eine Rechnung ist nicht (mehr) zur Zahlung freigegeben.");
  const bad = sel.filter((x) => !x.ibanOk);
  if (bad.length) throw invalid(`Keine gültige IBAN hinterlegt bei: ${bad.map((b) => b.issuer.name).join(", ")}.`);
  const txs: SepaTx[] = sel.filter((x) => x.transferCents > 0).map((x) => ({
    endToEndId: x.invoice.number ?? x.invoice.id.slice(0, 35), amountCents: x.transferCents, creditorName: x.issuer.name, creditorIban: x.issuer.iban!, creditorBic: x.issuer.bic,
    remittance: `Rechnung ${x.invoice.number} vom ${x.invoice.issueDate?.split("-").reverse().join(".")}${x.withholdCents ? ` abzgl. Bauabzugsteuer ${(x.withholdCents / 100).toFixed(2).replace(".", ",")} EUR` : ""}`,
  }));
  if (!txs.length) throw invalid("Kein zu überweisender Betrag.");
  const now = new Date();
  const msgId = `BP${now.toISOString().replace(/\D/g, "").slice(0, 14)}${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const xml = buildPain001({ msgId, createdAt: now, initiator: org.name, debtorName: org.name, debtorIban: org.iban, debtorBic: org.bic, executionDate, txs });
  const fileName = `SEPA_Ueberweisungen_${executionDate}_${msgId.slice(-6)}.xml`;
  const total = txs.reduce((a, t) => a + t.amountCents, 0);
  await db.transaction(async (tx) => {
    await tx.update(schema.paymentRequests).set({ status: "exported" }).where(inArray(schema.paymentRequests.invoiceId, sel.map((x) => x.invoice.id)));
    await tx.insert(schema.exportBatches).values({ organizationId: actor.orgId, kind: "sepa", periodFrom: executionDate, periodTo: executionDate, itemCount: txs.length, totalCents: total, fileName, sha256: sha(xml), createdById: actor.userId });
    await audit(tx, { orgId: actor.orgId, userId: actor.userId, action: "payment.sepa_exported", entity: "organization", entityId: actor.orgId, data: { invoices: sel.map((x) => x.invoice.number), totalCents: total, msgId } });
  });
  return { xml, fileName };
}

/** Rechnungsbuch (Excel) für Eingangs- oder Ausgangsrechnungen eines Zeitraums. */
export async function invoiceJournalXlsx(actor: Actor, direction: Direction, from: string, to: string) {
  assertCan(actor, "accounting.export");
  const list = await invoicesForPeriod(actor.orgId, direction, from, to);
  const accounts = await db.select().from(schema.partnerAccounts).where(eq(schema.partnerAccounts.organizationId, actor.orgId));
  const money = '#,##0.00 "€"';
  const wb = new ExcelJS.Workbook(); wb.creator = "Bauplattform"; wb.created = new Date();
  const s = wb.addWorksheet(direction === "eingang" ? "Eingangsrechnungen" : "Ausgangsrechnungen");
  s.columns = [
    { header: "Rechnungsnr.", width: 16 }, { header: "Datum", width: 11 }, { header: "Art", width: 14 }, { header: direction === "eingang" ? "Rechnungssteller" : "Empfänger", width: 30 },
    { header: "Personenkonto", width: 13 }, { header: "USt-IdNr./St.-Nr.", width: 18 }, { header: "Auftrag", width: 14 }, { header: "Projekt (KOST1)", width: 18 }, { header: "KG DIN 276 (KOST2)", width: 10 },
    { header: "Leistung von", width: 11 }, { header: "bis", width: 11 }, { header: "Netto", width: 14 }, { header: "USt %", width: 7 }, { header: "USt", width: 13 }, { header: "Brutto", width: 14 },
    { header: "§ 13b", width: 6 }, { header: "Einbehalt kum.", width: 13 }, { header: "bezahlt", width: 14 }, { header: "offen", width: 14 }, { header: "fällig", width: 11 }, { header: "Status", width: 18 },
  ];
  const typeLabel: Record<string, string> = { advance: "Vorauszahlung", progress: "Abschlag", partial: "Teilschluss", final: "Schlussrechnung", correction: "Korrektur", cancellation: "Storno" };
  for (const { inv, issuer, recipient, contract, kost1, kost2 } of list) {
    const p = direction === "eingang" ? issuer : recipient;
    const acc = p ? accounts.find((a) => a.partnerOrgId === p.id && a.kind === (direction === "eingang" ? "creditor" : "debtor"))?.accountNo ?? null : null;
    s.addRow([inv.number, inv.issueDate, typeLabel[inv.type] ?? inv.type, p?.name ?? "extern", acc, p?.vatId ?? p?.taxNumber ?? "", contract?.number ?? "", kost1, kost2,
      inv.servicePeriodStart, inv.servicePeriodEnd, inv.periodNetCents / 100, inv.reverseCharge13b ? 0 : inv.vatBp / 100, inv.vatCents / 100, inv.grossCents / 100,
      inv.reverseCharge13b ? "ja" : "", inv.retentionCents / 100, inv.paidCents / 100, (inv.payableCents - inv.paidCents) / 100, inv.dueDate, inv.status]);
  }
  for (const c of [12, 14, 15, 17, 18, 19]) s.getColumn(c).numFmt = money;
  s.getRow(1).font = { bold: true };
  s.views = [{ state: "frozen", ySplit: 1 }];
  const buf = await wb.xlsx.writeBuffer();
  const fileName = `Rechnungsbuch_${direction}_${from}_${to}.xlsx`;
  await db.insert(schema.exportBatches).values({ organizationId: actor.orgId, kind: "excel", periodFrom: from, periodTo: to, itemCount: list.length, totalCents: list.reduce((a, x) => a + x.inv.grossCents, 0), fileName, sha256: sha(new Uint8Array(buf as ArrayBuffer)), createdById: actor.userId });
  return { buf: new Uint8Array(buf as ArrayBuffer), fileName };
}

export async function exportLog(orgId: string) {
  return db.select({ e: schema.exportBatches, user: schema.users.name }).from(schema.exportBatches).innerJoin(schema.users, eq(schema.users.id, schema.exportBatches.createdById))
    .where(eq(schema.exportBatches.organizationId, orgId)).orderBy(desc(schema.exportBatches.createdAt)).limit(30);
}
