/**
 * Geld- und Mengenarithmetik ohne Floating-Point-Fehler.
 * - Beträge: ganzzahlige Cent (number, sicher bis 2^53).
 * - Mengen: Strings mit bis zu 3 Nachkommastellen, gerechnet mit decimal.js.
 * - Rundung: kaufmännisch (ROUND_HALF_UP) auf ganze Cent, pro Position.
 */
import Decimal from "decimal.js";

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export type Cents = number;
export const D = (v: Decimal.Value) => new Decimal(v);

function assertInt(n: number, what: string) {
  if (!Number.isSafeInteger(n)) throw new Error(`${what} muss ein ganzzahliger Cent-Betrag sein: ${n}`);
}

/** Menge × Einheitspreis → Cent, kaufmännisch gerundet. */
export function lineTotal(quantity: Decimal.Value, unitPriceCents: Cents): Cents {
  assertInt(unitPriceCents, "Einheitspreis");
  return D(quantity).mul(unitPriceCents).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
}

/** Anteil in Basispunkten (1 % = 100 bp). */
export function percentOf(amount: Cents, bp: number): Cents {
  assertInt(amount, "Betrag");
  return D(amount).mul(bp).div(10000).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
}

export function sum(values: Cents[]): Cents {
  return values.reduce((a, b) => {
    assertInt(b, "Summand");
    return a + b;
  }, 0);
}

export function normalizeQty(v: Decimal.Value): string {
  return D(v).toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toFixed(3);
}

/** Euro-Eingabe ("1.234,56", "1234.56", "1234") → Cent. Liefert null bei ungültiger Eingabe. */
export function parseEuroToCents(input: string | null | undefined): Cents | null {
  if (input == null) return null;
  let s = String(input).trim().replace(/\s|€/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return D(s).mul(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
}

/** Mengen-Eingabe ("1.234,5" oder "1234.5") → normalisierter String. */
export function parseQuantity(input: string | null | undefined): string | null {
  if (input == null) return null;
  let s = String(input).trim().replace(/\s/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return normalizeQty(s);
}

const eurFmt = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const eur0Fmt = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const numFmt = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 3 });

export function formatEUR(cents: Cents | null | undefined, opts?: { compact?: boolean }): string {
  if (cents == null) return "–";
  const v = cents / 100;
  return opts?.compact ? eur0Fmt.format(v) : eurFmt.format(v);
}

export function formatQty(q: string | number | null | undefined): string {
  if (q == null) return "–";
  return numFmt.format(Number(q));
}

export function centsToInput(cents: Cents | null | undefined): string {
  if (cents == null) return "";
  return (cents / 100).toFixed(2).replace(".", ",");
}
