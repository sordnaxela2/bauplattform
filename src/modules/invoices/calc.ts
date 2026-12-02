/**
 * Deterministische Rechnungsberechnung (kumulative Abschlagsrechnung nach deutscher Praxis).
 * Das Sprachmodell rechnet NIE; es liefert höchstens Mengen-/Prozentvorschläge, die hier berechnet werden.
 *
 * Ablauf:
 *  1. Kumulierte Leistung je Position = kumulierte Menge × EP (pro Position gerundet)
 *  2. − vertraglicher Nachlass (auf die kumulierte Summe)
 *  3. − Sicherheitseinbehalt (auf die kumulierte Summe nach Nachlass)
 *  4. − bereits abgerechnete Leistung (kumulierter Nettobetrag der vorherigen Rechnung nach Einbehalt)
 *  5. = Nettobetrag dieser Rechnung; USt darauf (bei § 13b UStG: 0, Hinweis auf Steuerschuldnerschaft)
 */
import { D, lineTotal, percentOf, sum, normalizeQty, type Cents } from "@/lib/money";

export type InvoiceLineInput = {
  contractItemId: string | null;
  ordinal: string; shortText: string; unit: string;
  contractQuantity: string; unitPriceCents: Cents;
  previousQuantity: string; cumulativeQuantity: string;
};

export type InvoiceCalcInput = {
  lines: InvoiceLineInput[];
  discountBp: number;
  retentionBp: number;
  vatBp: number;
  reverseCharge13b: boolean;
  /** Kumulierter Netto-Betrag nach Nachlass und Einbehalt aus der letzten nicht stornierten Rechnung. */
  previousCumulativeAfterRetentionCents: Cents;
};

export type InvoiceCalcResult = {
  lines: (InvoiceLineInput & { cumulativeNetCents: Cents; periodQuantity: string })[];
  cumulativeGrossWorkCents: Cents; // Summe Positionen vor Nachlass
  discountCents: Cents;
  cumulativeNetCents: Cents; // nach Nachlass
  retentionCents: Cents; // kumuliert
  cumulativeAfterRetentionCents: Cents;
  previousNetCents: Cents;
  periodNetCents: Cents;
  vatCents: Cents;
  grossCents: Cents;
  payableCents: Cents;
  warnings: string[];
  steps: { label: string; cents: Cents }[];
};

export function calculateInvoice(input: InvoiceCalcInput): InvoiceCalcResult {
  const warnings: string[] = [];
  const lines = input.lines.map((l) => {
    const cum = D(l.cumulativeQuantity);
    if (cum.isNegative()) throw new Error(`Negative Menge bei Position ${l.ordinal}.`);
    if (cum.lt(l.previousQuantity)) warnings.push(`Position ${l.ordinal}: kumulierte Menge kleiner als bereits abgerechnet (Korrektur).`);
    if (cum.gt(l.contractQuantity)) warnings.push(`Position ${l.ordinal}: Menge über Vertragsmenge (${l.contractQuantity} ${l.unit}). Mehrmengen ggf. als Nachtrag prüfen.`);
    return {
      ...l,
      cumulativeQuantity: normalizeQty(cum),
      periodQuantity: normalizeQty(cum.sub(l.previousQuantity)),
      cumulativeNetCents: lineTotal(cum, l.unitPriceCents),
    };
  });
  const cumulativeGrossWorkCents = sum(lines.map((l) => l.cumulativeNetCents));
  const discountCents = percentOf(cumulativeGrossWorkCents, input.discountBp);
  const cumulativeNetCents = cumulativeGrossWorkCents - discountCents;
  const retentionCents = percentOf(cumulativeNetCents, input.retentionBp);
  const cumulativeAfterRetentionCents = cumulativeNetCents - retentionCents;
  const previousNetCents = input.previousCumulativeAfterRetentionCents;
  const periodNetCents = cumulativeAfterRetentionCents - previousNetCents;
  if (periodNetCents < 0) warnings.push("Der Rechnungsbetrag ist negativ (Überzahlung aus Vorrechnungen).");
  const vatCents = input.reverseCharge13b ? 0 : percentOf(periodNetCents, input.vatBp);
  const grossCents = periodNetCents + vatCents;
  return {
    lines, cumulativeGrossWorkCents, discountCents, cumulativeNetCents, retentionCents, cumulativeAfterRetentionCents,
    previousNetCents, periodNetCents, vatCents, grossCents, payableCents: grossCents, warnings,
    steps: [
      { label: "Kumulierte Leistung (Positionen)", cents: cumulativeGrossWorkCents },
      { label: `Nachlass ${input.discountBp / 100} %`, cents: -discountCents },
      { label: "Kumulierte Leistung netto", cents: cumulativeNetCents },
      { label: `Sicherheitseinbehalt ${input.retentionBp / 100} %`, cents: -retentionCents },
      { label: "Abzüglich bereits abgerechnet", cents: -previousNetCents },
      { label: "Nettobetrag dieser Rechnung", cents: periodNetCents },
      { label: input.reverseCharge13b ? "USt (Steuerschuldnerschaft des Leistungsempfängers, § 13b UStG)" : `USt ${input.vatBp / 100} %`, cents: vatCents },
      { label: "Rechnungsbetrag brutto", cents: grossCents },
    ],
  };
}

/** Prozentangabe ("80 % fertig") → kumulierte Menge, auf 3 Nachkommastellen. */
export function quantityFromPercent(contractQuantity: string, percent: number): string {
  if (percent < 0 || percent > 200) throw new Error("Prozentwert außerhalb 0–200 %.");
  return normalizeQty(D(contractQuantity).mul(percent).div(100));
}
