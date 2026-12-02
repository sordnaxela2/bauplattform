/**
 * Preisspiegel. Vergleicht Angebote positionsweise, markiert fehlende Positionen und auffällige
 * Einheitspreise. Unterschiedliche Leistungsumfänge werden NICHT stillschweigend verglichen:
 * Angebote mit fehlenden Positionen erhalten `incomplete` und einen ergänzten Vergleichswert.
 */
import { D, lineTotal, percentOf, sum, type Cents } from "@/lib/money";

export type CmpItem = { id: string; ordinal: string; shortText: string; unit: string; quantity: string; estUnitPriceCents: Cents | null; itemType: string };
export type CmpBid = { id: string; name: string; discountBp: number; cashDiscountBp: number; prices: Record<string, Cents | null> };

export type CmpCell = { unitPriceCents: Cents | null; totalCents: Cents | null; flag: null | "missing" | "low" | "high" | "lowest" };

export type ComparisonResult = {
  rows: { item: CmpItem; cells: Record<string, CmpCell>; minUnitPriceCents: Cents | null; medianUnitPriceCents: Cents | null }[];
  totals: Record<string, {
    netBeforeDiscountCents: Cents; discountCents: Cents; netCents: Cents;
    missingCount: number; incomplete: boolean;
    /** Netto + fehlende Positionen zum Median der anderen Bieter (nur Vergleichswert, nicht Angebot!). */
    normalizedNetCents: Cents;
    deltaToLowestCents: Cents; deltaToEstimateCents: Cents | null; rank: number; flaggedCount: number;
  }>;
  estimateCents: Cents | null;
  lowestBidId: string | null;
};

function median(xs: number[]) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

/** Abweichung, ab der ein EP als auffällig gilt (±40 % vom Median der Bieter bzw. der Schätzung). */
export const OUTLIER_THRESHOLD = 0.4;

export function compareBids(items: CmpItem[], bids: CmpBid[]): ComparisonResult {
  const counted = items.filter((i) => i.itemType === "normal");
  const rows = items.map((item) => {
    const prices = bids.map((b) => b.prices[item.id]).filter((p): p is number => p != null);
    const med = median(prices) ?? item.estUnitPriceCents;
    const min = prices.length ? Math.min(...prices) : null;
    const cells: Record<string, CmpCell> = {};
    for (const b of bids) {
      const p = b.prices[item.id] ?? null;
      let flag: CmpCell["flag"] = null;
      if (p == null) flag = "missing";
      else if (med && prices.length + (item.estUnitPriceCents ? 1 : 0) >= 2) {
        const dev = (p - med) / med;
        if (dev <= -OUTLIER_THRESHOLD) flag = "low";
        else if (dev >= OUTLIER_THRESHOLD) flag = "high";
        else if (p === min && prices.length > 1) flag = "lowest";
      } else if (p === min && prices.length > 1) flag = "lowest";
      cells[b.id] = { unitPriceCents: p, totalCents: p == null ? null : lineTotal(item.quantity, p), flag };
    }
    return { item, cells, minUnitPriceCents: min, medianUnitPriceCents: median(prices) };
  });

  const estimateCents = counted.every((i) => i.estUnitPriceCents != null)
    ? sum(counted.map((i) => lineTotal(i.quantity, i.estUnitPriceCents!)))
    : null;

  const totals: ComparisonResult["totals"] = {};
  for (const b of bids) {
    const countedRows = rows.filter((r) => r.item.itemType === "normal");
    const net = sum(countedRows.map((r) => r.cells[b.id].totalCents ?? 0));
    const discount = percentOf(net, b.discountBp);
    const missing = countedRows.filter((r) => r.cells[b.id].unitPriceCents == null);
    const fill = sum(missing.map((r) => r.medianUnitPriceCents != null ? lineTotal(r.item.quantity, r.medianUnitPriceCents) : (r.item.estUnitPriceCents != null ? lineTotal(r.item.quantity, r.item.estUnitPriceCents) : 0)));
    totals[b.id] = {
      netBeforeDiscountCents: net, discountCents: discount, netCents: net - discount,
      missingCount: missing.length, incomplete: missing.length > 0,
      normalizedNetCents: net - discount + fill,
      deltaToLowestCents: 0, deltaToEstimateCents: null, rank: 0,
      flaggedCount: countedRows.filter((r) => r.cells[b.id].flag === "low" || r.cells[b.id].flag === "high").length,
    };
  }
  const ranked = [...bids].sort((a, b) => totals[a.id].normalizedNetCents - totals[b.id].normalizedNetCents);
  const lowest = ranked[0];
  ranked.forEach((b, i) => {
    totals[b.id].rank = i + 1;
    totals[b.id].deltaToLowestCents = totals[b.id].normalizedNetCents - totals[lowest.id].normalizedNetCents;
    totals[b.id].deltaToEstimateCents = estimateCents == null ? null : totals[b.id].netCents - estimateCents;
  });
  return { rows, totals, estimateCents, lowestBidId: lowest?.id ?? null };
}

export function bidNetTotal(items: { id: string; quantity: string; itemType: string }[], prices: Record<string, Cents | null>, discountBp: number) {
  const net = sum(items.filter((i) => i.itemType === "normal").map((i) => (prices[i.id] == null ? 0 : lineTotal(i.quantity, prices[i.id]!))));
  return net - percentOf(net, discountBp);
}

export const deviationPct = (a: Cents, b: Cents) => (b === 0 ? 0 : D(a - b).div(b).mul(100).toDecimalPlaces(1).toNumber());
