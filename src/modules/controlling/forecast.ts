/**
 * Baukostenprognose ohne Doppelzählung.
 * Je Budgetzeile (Gewerk/Kostengruppe):
 *  - Vergeben:  Prognose = aktuelle Auftragssumme (inkl. genehmigter Nachträge)
 *                          + offene Nachträge (Risiko) + erwartete Nachträge
 *                          , mindestens aber bereits geprüft abgerechnete Leistung.
 *  - Nicht vergeben: Prognose = aktuelles Budget (bzw. LV-Schätzung, falls höher angegeben).
 * Rechnungen und Zahlungen fließen NICHT zusätzlich in die Prognose ein (sie sind Teil der Auftragssumme).
 */
import type { Cents } from "@/lib/money";

export type BudgetLineInput = {
  id: string; label: string; originalCents: Cents; currentCents: Cents; expectedChangeCents: Cents;
  contracts: {
    originalNetCents: Cents; currentNetCents: Cents; openChangeOrdersCents: Cents;
    invoicedNetCents: Cents; approvedNetCents: Cents; paidGrossCents: Cents; openPayableGrossCents: Cents;
  }[];
  tenderEstimateCents?: Cents | null;
};

export type BudgetLineResult = BudgetLineInput & {
  awarded: boolean; awardedCents: Cents; approvedChangeCents: Cents; openChangeCents: Cents;
  invoicedNetCents: Cents; approvedNetCents: Cents; paidGrossCents: Cents; openPayableGrossCents: Cents;
  unawardedCents: Cents; forecastCents: Cents; varianceCents: Cents; remainingCostCents: Cents;
};

export function forecastLine(l: BudgetLineInput): BudgetLineResult {
  const awarded = l.contracts.length > 0;
  const s = (f: (c: BudgetLineInput["contracts"][number]) => number) => l.contracts.reduce((a, c) => a + f(c), 0);
  const awardedCents = s((c) => c.originalNetCents);
  const currentContract = s((c) => c.currentNetCents);
  const approvedChangeCents = currentContract - awardedCents;
  const openChangeCents = s((c) => c.openChangeOrdersCents);
  const invoicedNetCents = s((c) => c.invoicedNetCents);
  const approvedNetCents = s((c) => c.approvedNetCents);
  const paidGrossCents = s((c) => c.paidGrossCents);
  const openPayableGrossCents = s((c) => c.openPayableGrossCents);
  const forecastCents = awarded
    ? Math.max(currentContract + openChangeCents + l.expectedChangeCents, approvedNetCents)
    : Math.max(l.currentCents, l.tenderEstimateCents ?? 0) + l.expectedChangeCents;
  return {
    ...l, awarded, awardedCents, approvedChangeCents, openChangeCents, invoicedNetCents, approvedNetCents,
    paidGrossCents, openPayableGrossCents,
    unawardedCents: awarded ? 0 : l.currentCents,
    forecastCents, varianceCents: forecastCents - l.currentCents,
    remainingCostCents: forecastCents - approvedNetCents,
  };
}

export function forecastProject(lines: BudgetLineInput[]) {
  const rows = lines.map(forecastLine);
  const t = (k: keyof BudgetLineResult) => rows.reduce((a, r) => a + (r[k] as number), 0);
  return {
    rows,
    totals: {
      originalCents: t("originalCents"), currentCents: t("currentCents"), awardedCents: t("awardedCents"),
      approvedChangeCents: t("approvedChangeCents"), openChangeCents: t("openChangeCents"),
      expectedChangeCents: t("expectedChangeCents"), unawardedCents: t("unawardedCents"),
      invoicedNetCents: t("invoicedNetCents"), approvedNetCents: t("approvedNetCents"),
      paidGrossCents: t("paidGrossCents"), openPayableGrossCents: t("openPayableGrossCents"),
      forecastCents: t("forecastCents"), varianceCents: t("varianceCents"), remainingCostCents: t("remainingCostCents"),
    },
  };
}
