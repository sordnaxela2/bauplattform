/**
 * Buchhaltungs- und Zahlungsexporte: XRechnung, DATEV-Buchungsstapel, SEPA-Überweisungsdatei,
 * Freistellungsbescheinigungen (Bauabzugsteuer). Alle Exporte werden protokolliert (export_runs + audit_logs).
 */
import { and, asc, eq, gte, inArray, lte, ne, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { assertCan, type Actor } from "@/lib/actor";
import { audit } from "@/lib/audit";
import { invalid, notFound } from "@/lib/errors";
import { sha256 } from "@/lib/hash";
import { INVOICE_TYPES } from "@/lib/labels";
import { BRAND } from "@/lib/brand";
import { buildXRechnungUbl, EInvoiceError, type EInvoiceInput, type EParty } from "./xrechnung";
import { buildDatevCsv, toWindows1252, type DatevBooking } from "./datev";
import { buildSepaPain001, isValidIban } from "./sepa";
import { withholdingCheck, validCertificate } from "./withholding";

export type AccountingSettings = typeof schema.accountingSettings.$inferSelect;

export async function getAccountingSettings(orgId: string): Promise<AccountingSettings> {
  const row = await db.query.accountingSettings.findFirst({ where: eq(schema.accountingSettings.organizationId, orgId) });
  if (row) return row;
  return {
    organizationId: orgId, consultantNo: null, clientNo: null, fiscalYearStartMonth: 1, accountLength: 4, chartOfAccounts: "SKR03",
    expenseAccount: "3100", revenueAccount: "8400", inputVatDeductible: true, buInputVat: "9", buInput13b: "94", buOutputVat: "3", buOutput13b: "46",
    firstCreditorNo: 70000, firstDebtorNo: 10000, projectCostCenters: {}, buyerReference: null,
    invoiceContactName: null, invoiceContactPhone: null, invoiceContactEmail: null, updatedAt: new Date(),
  };
}

export type SettingsInput = Omit<AccountingSettings, "organizationId" | "updatedAt">;

export async function saveAccountingSettings(actor: Actor, input: SettingsInput) {
  assertCan(actor, "accounting.export");
  if (input.consultantNo != null && !(input.consultantNo >= 1001 && input.consultantNo <= 9999999)) throw invalid("Beraternummer: 4 bis 7 Ziffern (ab 1001).");
  if (input.clientNo != null && !(input.clientNo >= 1 && input.clientNo <= 99999)) throw invalid("Mandantennummer: 1 bis 5 Ziffern.");
  if (input.accountLength < 4 || input.accountLength > 8) throw invalid("Sachkontenlänge: 4 bis 8.");
  if (input.fiscalYearStartMonth < 1 || input.fiscalYearStartMonth > 12) throw invalid("Beginn des Wirtschaftsjahres: Monat 1 bis 12.");
  for (const [k, v] of Object.entries({ Aufwandskonto: input.expenseAccount, Erlöskonto: input.revenueAccount })) {
    if (!/^\d+$/.test(v) || v.length > input.accountLength) throw invalid(`${k}: nur Ziffern, höchstens ${input.accountLength} Stellen.`);
  }
  for (const v of [input.buInputVat, input.buInput13b, input.buOutputVat, input.buOutput13b]) if (!/^\d{0,4}$/.test(v)) throw invalid("BU-Schlüssel: höchstens 4 Ziffern oder leer.");
  if (input.invoiceContactEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(input.invoiceContactEmail)) throw invalid("Ungültige E-Mail-Adresse für den Rechnungskontakt.");
  const values = { ...input, organizationId: actor.orgId, updatedAt: new Date() };
  await db.insert(schema.accountingSettings).values(values).onConflictDoUpdate({ target: schema.accountingSettings.organizationId, set: values });
  await audit(db, { orgId: actor.orgId, userId: actor.userId, action: "accounting.settings_saved", entity: "organization", entityId: actor.orgId });
}

// ---------------------------------------------------------------- XRechnung

const TYPE_CODE: Record<string, EInvoiceInput["typeCode"]> = { advance: "875", progress: "875", partial: "875", final: "877", correction: "384", cancellation: "384" };

async function orgContactEmail(orgId: string): Promise<string | null> {
  const [m] = await db.select({ email: schema.users.email }).from(schema.organizationMembers).innerJoin(schema.users, eq(schema.users.id, schema.organizationMembers.userId))
    .where(eq(schema.organizationMembers.organizationId, orgId)).orderBy(sql`case ${schema.organizationMembers.role} when 'owner' then 0 when 'accountant' then 1 when 'commercial' then 2 when 'admin' then 3 else 9 end`, asc(schema.users.email)).limit(1);
  return m?.email ?? null;
}

/** Erzeugt die XRechnung zu einer eingereichten Rechnung. Zugriff: Aussteller oder Empfänger (404 sonst). */
export async function exportXRechnung(actor: Actor, invoiceId: string): Promise<{ fileName: string; xml: string }> {
  const inv = await db.query.invoices.findFirst({ where: and(eq(schema.invoices.id, invoiceId), or(eq(schema.invoices.issuerOrgId, actor.orgId), eq(schema.invoices.recipientOrgId, actor.orgId))) });
  if (!inv || (inv.status === "draft" && inv.issuerOrgId !== actor.orgId)) throw notFound("Rechnung nicht gefunden.");
  if (inv.status === "draft" || !inv.number || !inv.issueDate) throw invalid("Eine E-Rechnung kann erst nach dem Einreichen erzeugt werden (Rechnungsnummer und -datum werden dabei vergeben).");
  if (!inv.recipientOrgId) throw invalid("E-Rechnung ist nur für Empfänger auf der Plattform verfügbar.");
  const [issuer, recipient, contract, items, sIssuer, sRecipient] = await Promise.all([
    db.query.organizations.findFirst({ where: eq(schema.organizations.id, inv.issuerOrgId) }),
    db.query.organizations.findFirst({ where: eq(schema.organizations.id, inv.recipientOrgId) }),
    inv.contractId ? db.query.contracts.findFirst({ where: eq(schema.contracts.id, inv.contractId) }) : null,
    db.select().from(schema.invoiceItems).where(eq(schema.invoiceItems.invoiceId, invoiceId)).orderBy(asc(schema.invoiceItems.sortOrder)),
    getAccountingSettings(inv.issuerOrgId),
    getAccountingSettings(inv.recipientOrgId),
  ]);
  if (!issuer || !recipient) throw notFound();
  const project = contract ? await db.query.projects.findFirst({ where: eq(schema.projects.id, contract.projectId) }) : null;
  // Festgeschriebene Ausstellerdaten haben Vorrang (Stand bei Einreichung)
  const snap = (inv.finalSnapshot as { issuer?: Partial<typeof issuer> } | null)?.issuer ?? {};
  const issuerEmail = sIssuer.invoiceContactEmail ?? (await orgContactEmail(issuer.id)) ?? "";
  const recipientEmail = sRecipient.invoiceContactEmail ?? (await orgContactEmail(recipient.id)) ?? "";
  const seller: EParty = {
    name: issuer.name, street: snap.street ?? issuer.street, postalCode: snap.postalCode ?? issuer.postalCode, city: snap.city ?? issuer.city,
    vatId: snap.vatId ?? issuer.vatId, taxNumber: snap.taxNumber ?? issuer.taxNumber, endpointEmail: issuerEmail,
    contact: { name: sIssuer.invoiceContactName ?? issuer.name, phone: sIssuer.invoiceContactPhone ?? "", email: issuerEmail },
  };
  const buyer: EParty = { name: recipient.name, street: recipient.street, postalCode: recipient.postalCode, city: recipient.city, vatId: recipient.vatId, endpointEmail: recipientEmail };

  let lines: EInvoiceInput["lines"];
  let allowances: EInvoiceInput["allowances"] = [];
  let preceding: EInvoiceInput["precedingInvoice"] = null;
  const notes: string[] = [];
  if (inv.type === "cancellation") {
    const orig = inv.correctsInvoiceId ? await db.query.invoices.findFirst({ where: eq(schema.invoices.id, inv.correctsInvoiceId) }) : null;
    preceding = orig?.number ? { number: orig.number, issueDate: orig.issueDate } : null;
    notes.push(`Stornorechnung zu ${orig?.number ?? "–"}. Grund: ${(inv.calculation as { reason?: string })?.reason ?? "–"}`);
    lines = [{ id: "1", name: `Stornierung der Rechnung ${orig?.number ?? ""}`.trim(), quantity: "-1", unit: "psch", unitPriceCents: -inv.periodNetCents, netCents: inv.periodNetCents }];
  } else {
    const billed = items.filter((l) => Number(l.cumulativeQuantity) !== 0);
    lines = billed.map((l) => ({ id: l.ordinal, name: l.shortText, quantity: l.cumulativeQuantity, unit: l.unit, unitPriceCents: l.unitPriceCents, netCents: l.cumulativeNetCents }));
    const work = billed.reduce((a, l) => a + l.cumulativeNetCents, 0);
    const discount = work - inv.cumulativeNetCents;
    if (discount) allowances.push({ reason: `Vertraglicher Nachlass${contract ? ` ${(contract.discountBp / 100).toLocaleString("de-DE")} %` : ""}`, cents: discount });
    if (inv.retentionCents) allowances.push({ reason: `Sicherheitseinbehalt${contract ? ` ${(contract.retentionBp / 100).toLocaleString("de-DE")} %` : ""} (kumuliert)`, cents: inv.retentionCents });
    if (inv.previousNetCents) allowances.push({ reason: "Abzüglich bereits abgerechneter Abschlagsrechnungen (netto)", cents: inv.previousNetCents });
    allowances = allowances.filter((a) => a.cents !== 0);
    if (inv.type === "progress" || inv.type === "advance" || inv.type === "partial") notes.push(`${inv.sequenceNo}. Abschlagsrechnung (kumulativ). Kumulierte Leistung netto nach Nachlass: ${(inv.cumulativeNetCents / 100).toFixed(2)} EUR.`);
    if (inv.type === "final") notes.push("Schlussrechnung (kumulativ, unter Abzug der geleisteten Abschläge).");
  }
  if (inv.reverseCharge13b) notes.push("Steuerschuldnerschaft des Leistungsempfängers gemäß § 13b UStG.");
  if (inv.finalSha256) notes.push(`Plattform-Beleg festgeschrieben, SHA-256 ${inv.finalSha256}.`);

  const input: EInvoiceInput = {
    number: inv.number, issueDate: inv.issueDate, dueDate: inv.dueDate, typeCode: TYPE_CODE[inv.type] ?? "380",
    buyerReference: sRecipient.buyerReference ?? contract?.number ?? inv.number,
    contractReference: contract?.number ?? null, projectReference: project?.name.slice(0, 100) ?? null, precedingInvoice: preceding,
    servicePeriod: inv.servicePeriodStart && inv.servicePeriodEnd ? { start: inv.servicePeriodStart, end: inv.servicePeriodEnd } : null,
    seller, buyer, payment: { iban: snap.iban ?? issuer.iban ?? "", bic: snap.bic ?? issuer.bic, accountName: issuer.name, reference: inv.number },
    paymentTermsNote: inv.dueDate ? `Zahlbar ohne Abzug bis ${inv.dueDate.split("-").reverse().join(".")}.` : "Zahlbar ohne Abzug.",
    notes, lines, allowances, vatRateBp: inv.vatBp, reverseCharge13b: inv.reverseCharge13b,
    expected: { netCents: inv.periodNetCents, vatCents: inv.vatCents, grossCents: inv.grossCents },
  };
  let xml: string;
  try { xml = buildXRechnungUbl(input); } catch (e) { if (e instanceof EInvoiceError) throw invalid(`E-Rechnung kann nicht erzeugt werden: ${e.message}`); throw e; }
  await audit(db, { orgId: actor.orgId, userId: actor.userId, action: "invoice.xrechnung_exported", entity: "invoice", entityId: inv.id, data: { sha256: sha256(xml) } });
  return { fileName: `XRechnung_${inv.number}.xml`, xml };
}

// ---------------------------------------------------------------- DATEV

async function partnerAccount(orgId: string, partnerOrgId: string, kind: "creditor" | "debtor", first: number): Promise<number> {
  const existing = await db.query.partnerAccounts.findFirst({ where: and(eq(schema.partnerAccounts.organizationId, orgId), eq(schema.partnerAccounts.partnerOrgId, partnerOrgId), eq(schema.partnerAccounts.kind, kind)) });
  if (existing) return existing.accountNo;
  const [{ max }] = await db.select({ max: sql<number | null>`max(${schema.partnerAccounts.accountNo})` }).from(schema.partnerAccounts)
    .where(and(eq(schema.partnerAccounts.organizationId, orgId), eq(schema.partnerAccounts.kind, kind)));
  const accountNo = max != null ? Number(max) + 1 : first;
  await db.insert(schema.partnerAccounts).values({ organizationId: orgId, partnerOrgId, kind, accountNo }).onConflictDoNothing();
  return accountNo;
}

export type DatevDirection = "eingang" | "ausgang";

export async function exportDatev(actor: Actor, opts: { from: string; to: string; direction: DatevDirection }) {
  assertCan(actor, "accounting.export");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(opts.from) || !/^\d{4}-\d{2}-\d{2}$/.test(opts.to) || opts.from > opts.to) throw invalid("Bitte einen gültigen Zeitraum angeben.");
  const st = await getAccountingSettings(actor.orgId);
  if (!st.consultantNo || !st.clientNo) throw invalid("Bitte zuerst Berater- und Mandantennummer (DATEV) hinterlegen.");
  const fyStartYear = Number(opts.from.slice(0, 4)) - (Number(opts.from.slice(5, 7)) < st.fiscalYearStartMonth ? 1 : 0);
  const fiscalYearStart = `${fyStartYear}-${String(st.fiscalYearStartMonth).padStart(2, "0")}-01`;
  const fyEnd = new Date(Date.UTC(fyStartYear + 1, st.fiscalYearStartMonth - 1, 0)).toISOString().slice(0, 10);
  if (opts.to > fyEnd) throw invalid(`Der Zeitraum muss im selben Wirtschaftsjahr liegen (bis ${fyEnd.split("-").reverse().join(".")}).`);

  const eingang = opts.direction === "eingang";
  const side = eingang ? schema.invoices.recipientOrgId : schema.invoices.issuerOrgId;
  const rows = await db.select().from(schema.invoices).where(and(
    eq(side, actor.orgId), ne(schema.invoices.status, "draft"), eingang ? ne(schema.invoices.status, "rejected") : undefined,
    gte(schema.invoices.issueDate, opts.from), lte(schema.invoices.issueDate, opts.to),
  )).orderBy(asc(schema.invoices.issueDate), asc(schema.invoices.number));
  if (!rows.length) throw invalid("Im gewählten Zeitraum gibt es keine Rechnungen für den Export.");

  const contractIds = [...new Set(rows.map((r) => r.contractId).filter(Boolean))] as string[];
  const contracts = contractIds.length ? await db.select().from(schema.contracts).where(inArray(schema.contracts.id, contractIds)) : [];
  const partnerIds = [...new Set(rows.map((r) => (eingang ? r.issuerOrgId : r.recipientOrgId)).filter(Boolean))] as string[];
  const partners = partnerIds.length ? await db.select().from(schema.organizations).where(inArray(schema.organizations.id, partnerIds)) : [];
  const costCenters = (st.projectCostCenters ?? {}) as Record<string, string>;

  const bookings: DatevBooking[] = [];
  for (const r of rows) {
    const partnerId = eingang ? r.issuerOrgId : r.recipientOrgId;
    if (!partnerId) continue;
    const partner = partners.find((p) => p.id === partnerId);
    const pAcc = String(await partnerAccount(actor.orgId, partnerId, eingang ? "creditor" : "debtor", eingang ? st.firstCreditorNo : st.firstDebtorNo));
    const c = contracts.find((x) => x.id === r.contractId);
    const bu = eingang ? (r.reverseCharge13b ? st.buInput13b : st.inputVatDeductible ? st.buInputVat : "") : r.reverseCharge13b ? st.buOutput13b : st.buOutputVat;
    const label = r.type === "progress" ? `${r.sequenceNo}. AR` : INVOICE_TYPES[r.type] ?? r.type;
    bookings.push({
      amountCents: r.grossCents, debitCredit: "S",
      account: eingang ? st.expenseAccount : pAcc, contraAccount: eingang ? pAcc : st.revenueAccount, buKey: bu,
      documentDate: r.issueDate!, documentNo: r.number ?? r.id.slice(0, 8), text: `${partner?.name ?? ""} ${label} ${c?.number ?? ""}`.trim(),
      costCenter1: c ? costCenters[c.projectId] ?? "" : "", costCenter2: c?.number ?? "", orderNo: c?.number ?? "",
      serviceDate: r.servicePeriodEnd, dueDate: r.dueDate,
      info: [{ kind: "Plattform-Beleg", content: r.id }, ...(r.finalSha256 ? [{ kind: "SHA-256", content: r.finalSha256 }] : []), ...(r.retentionCents ? [{ kind: "Sicherheitseinbehalt", content: (r.retentionCents / 100).toFixed(2).replace(".", ",") }] : [])],
    });
  }
  const now = new Date();
  const csv = buildDatevCsv({
    consultantNo: st.consultantNo, clientNo: st.clientNo, fiscalYearStart, accountLength: st.accountLength, from: opts.from, to: opts.to,
    label: `${BRAND.name} ${eingang ? "Eingang" : "Ausgang"} ${opts.from.slice(5, 7)}/${opts.from.slice(0, 4)}`, createdAt: now, exportedBy: BRAND.name,
    chartOfAccounts: st.chartOfAccounts === "SKR04" ? "04" : "03",
  }, bookings);
  const bytes = toWindows1252(csv);
  const fileName = `EXTF_Buchungsstapel_${eingang ? "Eingang" : "Ausgang"}_${opts.from}_${opts.to}.csv`;
  const hash = sha256(Buffer.from(bytes));
  await db.transaction(async (tx) => {
    await tx.insert(schema.exportRuns).values({ organizationId: actor.orgId, kind: "datev", periodFrom: opts.from, periodTo: opts.to, fileName, sha256: hash, recordCount: bookings.length, totalCents: bookings.reduce((a, b) => a + b.amountCents, 0), invoiceIds: rows.map((r) => r.id), createdById: actor.userId });
    await audit(tx, { orgId: actor.orgId, userId: actor.userId, action: "accounting.datev_exported", entity: "organization", entityId: actor.orgId, data: { ...opts, count: bookings.length, sha256: hash } });
  });
  return { fileName, bytes, count: bookings.length };
}

// ---------------------------------------------------------------- SEPA & Bauabzugsteuer

const isBusiness = (o: { clientType: string | null; kind: string }) => o.kind !== "client" || o.clientType !== "privat";

async function yearToDateGross(recipientOrgId: string, issuerOrgId: string, year: string) {
  const [{ s }] = await db.select({ s: sql<string | null>`coalesce(sum(${schema.invoices.grossCents}), 0)` }).from(schema.invoices).where(and(
    eq(schema.invoices.recipientOrgId, recipientOrgId), eq(schema.invoices.issuerOrgId, issuerOrgId), ne(schema.invoices.status, "draft"), ne(schema.invoices.status, "rejected"),
    gte(schema.invoices.issueDate, `${year}-01-01`), lte(schema.invoices.issueDate, `${year}-12-31`)));
  return Number(s ?? 0);
}

/** Hinweis zur Bauabzugsteuer für eine Rechnung (für Prüfung und Zahlungsfreigabe). */
export async function withholdingForInvoice(invoiceId: string) {
  const inv = await db.query.invoices.findFirst({ where: eq(schema.invoices.id, invoiceId) });
  if (!inv?.recipientOrgId || !inv.contractId) return null;
  const recipient = await db.query.organizations.findFirst({ where: eq(schema.organizations.id, inv.recipientOrgId) });
  if (!recipient) return null;
  const certs = await db.select().from(schema.taxExemptionCertificates).where(eq(schema.taxExemptionCertificates.organizationId, inv.issuerOrgId));
  const onDate = inv.issueDate ?? new Date().toISOString().slice(0, 10);
  return withholdingCheck({ certs, onDate, recipientIsBusiness: isBusiness(recipient), yearToDateGrossCents: await yearToDateGross(inv.recipientOrgId, inv.issuerOrgId, onDate.slice(0, 4)) });
}

/** Offene Zahlungsaufträge mit Exportfähigkeit (IBAN, Freistellungsbescheinigung). */
export async function sepaCandidates(orgId: string) {
  const rows = await db.select({ r: schema.paymentRequests, i: schema.invoices, issuer: schema.organizations }).from(schema.paymentRequests)
    .innerJoin(schema.invoices, eq(schema.invoices.id, schema.paymentRequests.invoiceId)).innerJoin(schema.organizations, eq(schema.organizations.id, schema.invoices.issuerOrgId))
    .where(and(eq(schema.paymentRequests.organizationId, orgId), inArray(schema.invoices.status, ["payment_released", "partially_paid"])))
    .orderBy(asc(schema.invoices.dueDate));
  const today = new Date().toISOString().slice(0, 10);
  const out = [];
  for (const x of rows) {
    const certs = await db.select().from(schema.taxExemptionCertificates).where(eq(schema.taxExemptionCertificates.organizationId, x.i.issuerOrgId));
    const problems: string[] = [];
    if (!isValidIban(x.issuer.iban)) problems.push("IBAN des Empfängers fehlt oder ist ungültig.");
    const ytd = await yearToDateGross(orgId, x.i.issuerOrgId, today.slice(0, 4));
    if (!validCertificate(certs, today) && ytd > 5_000_00) problems.push("Keine gültige Freistellungsbescheinigung (§ 48b EStG): Bauabzugsteuer klären, nicht im SEPA-Export.");
    out.push({ requestId: x.r.id, requestStatus: x.r.status, invoiceId: x.i.id, number: x.i.number, issuer: x.issuer.name, dueDate: x.i.dueDate, openCents: x.i.payableCents - x.i.paidCents, problems });
  }
  return out;
}

export async function exportSepa(actor: Actor, opts: { executionDate: string; requestIds: string[] }) {
  assertCan(actor, "invoice.release_payment");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(opts.executionDate) || opts.executionDate < new Date().toISOString().slice(0, 10)) throw invalid("Bitte ein Ausführungsdatum ab heute angeben.");
  const org = await db.query.organizations.findFirst({ where: eq(schema.organizations.id, actor.orgId) });
  if (!org) throw notFound();
  const all = await sepaCandidates(actor.orgId);
  const chosen = all.filter((c) => opts.requestIds.includes(c.requestId));
  if (!chosen.length) throw invalid("Bitte mindestens einen Zahlungsauftrag auswählen.");
  const blocked = chosen.filter((c) => c.problems.length);
  if (blocked.length) throw invalid(`Nicht exportierbar: ${blocked.map((b) => `${b.number} (${b.problems.join(" ")})`).join("; ")}`);
  const invoices = await db.select({ i: schema.invoices, issuer: schema.organizations }).from(schema.invoices).innerJoin(schema.organizations, eq(schema.organizations.id, schema.invoices.issuerOrgId))
    .where(inArray(schema.invoices.id, chosen.map((c) => c.invoiceId)));
  const now = new Date();
  const messageId = `BP-${now.toISOString().replace(/\D/g, "").slice(0, 14)}-${actor.orgId.slice(0, 8)}`;
  const xml = buildSepaPain001({
    messageId, createdAt: now, executionDate: opts.executionDate, debtorName: org.name, debtorIban: org.iban ?? "", debtorBic: org.bic,
    transfers: chosen.map((c) => { const x = invoices.find((v) => v.i.id === c.invoiceId)!; return { endToEndId: x.i.number ?? x.i.id.slice(0, 35), amountCents: c.openCents, creditorName: x.issuer.name, creditorIban: x.issuer.iban ?? "", creditorBic: x.issuer.bic, remittance: `${x.i.number} ${org.name}` }; }),
  });
  const fileName = `SEPA_Ueberweisungen_${opts.executionDate}.xml`;
  const hash = sha256(xml);
  await db.transaction(async (tx) => {
    await tx.update(schema.paymentRequests).set({ status: "exported" }).where(inArray(schema.paymentRequests.id, chosen.map((c) => c.requestId)));
    await tx.insert(schema.exportRuns).values({ organizationId: actor.orgId, kind: "sepa", periodFrom: opts.executionDate, periodTo: opts.executionDate, fileName, sha256: hash, recordCount: chosen.length, totalCents: chosen.reduce((a, c) => a + c.openCents, 0), invoiceIds: chosen.map((c) => c.invoiceId), createdById: actor.userId });
    await audit(tx, { orgId: actor.orgId, userId: actor.userId, action: "payment.sepa_exported", entity: "organization", entityId: actor.orgId, data: { count: chosen.length, sha256: hash } });
  });
  return { fileName, xml };
}

export async function addExemptionCertificate(actor: Actor, input: { certificateNo: string; taxOffice: string; validFrom: string; validUntil: string }) {
  assertCan(actor, "org.manage");
  if (!input.certificateNo.trim() || !input.taxOffice.trim()) throw invalid("Bitte Nummer und ausstellendes Finanzamt angeben.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.validFrom) || !/^\d{4}-\d{2}-\d{2}$/.test(input.validUntil) || input.validFrom > input.validUntil) throw invalid("Bitte einen gültigen Gültigkeitszeitraum angeben.");
  await db.insert(schema.taxExemptionCertificates).values({ organizationId: actor.orgId, ...input, createdById: actor.userId });
  await audit(db, { orgId: actor.orgId, userId: actor.userId, action: "org.exemption_certificate_added", entity: "organization", entityId: actor.orgId, data: input });
}

export async function listExportRuns(orgId: string) {
  return db.select({ e: schema.exportRuns, user: schema.users.name }).from(schema.exportRuns).leftJoin(schema.users, eq(schema.users.id, schema.exportRuns.createdById))
    .where(eq(schema.exportRuns.organizationId, orgId)).orderBy(sql`${schema.exportRuns.createdAt} desc`).limit(50);
}
