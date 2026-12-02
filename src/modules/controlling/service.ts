import { and, asc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { forecastProject, type BudgetLineInput } from "./forecast";
import { COUNTING_INVOICE_STATUSES } from "@/modules/invoices/service";

const APPROVED = ["commercially_approved", "payment_released", "partially_paid", "paid"] as const;

/** Lädt alle Controlling-Kennzahlen eines Projekts (nach Gewerk/Budgetzeile). */
export async function projectControlling(projectId: string) {
  const project = await db.query.projects.findFirst({ where: eq(schema.projects.id, projectId) });
  if (!project) throw new Error("Projekt nicht gefunden");
  const budgets = await db.select().from(schema.projectBudgets).where(eq(schema.projectBudgets.projectId, projectId)).orderBy(asc(schema.projectBudgets.label));
  const contracts = await db.select({ c: schema.contracts, tradeId: schema.tenders.tradeId, contractor: schema.organizations.name })
    .from(schema.contracts).innerJoin(schema.tenders, eq(schema.tenders.id, schema.contracts.tenderId))
    .innerJoin(schema.organizations, eq(schema.organizations.id, schema.contracts.contractorOrgId))
    .where(eq(schema.contracts.projectId, projectId));
  const cIds = contracts.map((c) => c.c.id);
  const cos = cIds.length ? await db.select().from(schema.changeOrders).where(inArray(schema.changeOrders.contractId, cIds)) : [];
  const invs = cIds.length ? await db.select().from(schema.invoices).where(and(inArray(schema.invoices.contractId, cIds), inArray(schema.invoices.status, COUNTING_INVOICE_STATUSES))) : [];
  const tenders = await db.select().from(schema.tenders).where(eq(schema.tenders.projectId, projectId));

  const lastCumulative = (contractId: string, filter: (s: string) => boolean) => {
    const rows = invs.filter((i) => i.contractId === contractId && i.type !== "cancellation" && filter(i.status)).sort((a, b) => b.sequenceNo - a.sequenceNo);
    return rows[0] ? rows[0].cumulativeNetCents : 0;
  };
  const contractMetrics = (contractId: string) => {
    const c = contracts.find((x) => x.c.id === contractId)!.c;
    const ci = invs.filter((i) => i.contractId === contractId && i.type !== "cancellation");
    return {
      originalNetCents: c.originalNetCents, currentNetCents: c.currentNetCents,
      openChangeOrdersCents: cos.filter((x) => x.contractId === contractId && x.status === "submitted").reduce((a, x) => a + x.netCents, 0),
      invoicedNetCents: lastCumulative(contractId, () => true),
      approvedNetCents: lastCumulative(contractId, (s) => (APPROVED as readonly string[]).includes(s)),
      paidGrossCents: ci.reduce((a, i) => a + i.paidCents, 0),
      openPayableGrossCents: ci.filter((i) => i.status !== "rejected").reduce((a, i) => a + i.payableCents - i.paidCents, 0),
    };
  };

  const used = new Set<string>();
  const lines: (BudgetLineInput & { tradeId: string | null; costGroupCode: string | null; contractsInfo: { id: string; number: string; contractor: string }[] })[] = budgets.map((b) => {
    const cs = contracts.filter((c) => b.tradeId && c.tradeId === b.tradeId);
    cs.forEach((c) => used.add(c.c.id));
    const tEst = tenders.filter((t) => t.tradeId === b.tradeId && t.status !== "awarded" && t.status !== "cancelled").reduce((a, t) => a + (t.estimatedVolumeCents ?? 0), 0);
    return {
      id: b.id, label: b.label, originalCents: b.originalCents, currentCents: b.currentCents, expectedChangeCents: b.expectedChangeCents,
      contracts: cs.map((c) => contractMetrics(c.c.id)), tenderEstimateCents: tEst || null, tradeId: b.tradeId, costGroupCode: b.costGroupCode,
      contractsInfo: cs.map((c) => ({ id: c.c.id, number: c.c.number, contractor: c.contractor })),
    };
  });
  // Verträge ohne Budgetzeile → eigene Zeile mit Budget 0 (sichtbar als Abweichung)
  for (const c of contracts.filter((x) => !used.has(x.c.id))) {
    lines.push({ id: `c-${c.c.id}`, label: `Ohne Budgetzeile: ${c.c.number}`, originalCents: 0, currentCents: 0, expectedChangeCents: 0, contracts: [contractMetrics(c.c.id)], tradeId: c.tradeId, costGroupCode: null, contractsInfo: [{ id: c.c.id, number: c.c.number, contractor: c.contractor }] });
  }
  const forecast = forecastProject(lines);
  const rows = forecast.rows.map((r, i) => ({ ...r, tradeId: lines[i].tradeId, costGroupCode: lines[i].costGroupCode, contractsInfo: lines[i].contractsInfo }));

  // Cashflow: Zahlungen je Monat (Ist) + offene Fälligkeiten (Plan)
  const payments = cIds.length ? await db.select({ p: schema.payments }).from(schema.payments).innerJoin(schema.invoices, eq(schema.invoices.id, schema.payments.invoiceId)).where(inArray(schema.invoices.contractId, cIds)) : [];
  const months = new Map<string, { paid: number; due: number }>();
  for (const { p } of payments) { const k = p.paidOn.slice(0, 7); const m = months.get(k) ?? { paid: 0, due: 0 }; m.paid += p.amountCents; months.set(k, m); }
  for (const i of invs.filter((x) => x.status !== "rejected" && x.payableCents > x.paidCents && x.dueDate)) { const k = i.dueDate!.slice(0, 7); const m = months.get(k) ?? { paid: 0, due: 0 }; m.due += i.payableCents - i.paidCents; months.set(k, m); }
  const cashflow = [...months.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, v]) => ({ month, ...v }));

  const progress = await db.select().from(schema.progressReports).where(eq(schema.progressReports.projectId, projectId)).orderBy(asc(schema.progressReports.reportedAt));
  const changeOrders = cos.map((co) => ({ ...co, contract: contracts.find((c) => c.c.id === co.contractId)!.c.number, contractor: contracts.find((c) => c.c.id === co.contractId)!.contractor }));
  return { project, rows, totals: forecast.totals, cashflow, contracts, invoices: invs, changeOrders, progress, tenders };
}
