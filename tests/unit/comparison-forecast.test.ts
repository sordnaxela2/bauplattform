import { describe, it, expect } from "vitest";
import { compareBids } from "@/modules/bids/comparison";
import { forecastProject } from "@/modules/controlling/forecast";
import { scoreContractor } from "@/modules/matching/score";
import { can } from "@/lib/permissions";

const items = [
  { id: "i1", ordinal: "01.001", shortText: "BE", unit: "psch", quantity: "1", estUnitPriceCents: 500000, itemType: "normal" },
  { id: "i2", ordinal: "01.002", shortText: "Wand", unit: "m²", quantity: "450", estUnitPriceCents: 8500, itemType: "normal" },
  { id: "i3", ordinal: "01.003", shortText: "Bedarf", unit: "h", quantity: "10", estUnitPriceCents: 5000, itemType: "contingency" },
];

describe("Preisspiegel", () => {
  it("vergleicht, markiert fehlende Positionen und Ausreißer", () => {
    const r = compareBids(items, [
      { id: "A", name: "A", discountBp: 0, cashDiscountBp: 0, prices: { i1: 500000, i2: 8500, i3: 5000 } },
      { id: "B", name: "B", discountBp: 200, cashDiscountBp: 0, prices: { i1: 480000, i2: 9333 } },
      { id: "C", name: "C", discountBp: 0, cashDiscountBp: 0, prices: { i1: 600000, i2: null as unknown as number } },
    ]);
    expect(r.totals.A.netCents).toBe(4325000);
    expect(r.totals.B.discountCents).toBe(Math.round((480000 + 4199850) * 0.02));
    expect(r.totals.C.incomplete).toBe(true);
    expect(r.totals.C.missingCount).toBe(1);
    expect(r.totals.C.normalizedNetCents).toBeGreaterThan(r.totals.C.netCents);
    expect(r.estimateCents).toBe(4325000); // Bedarfsposition zählt nicht
    expect(r.rows[1].cells.C.flag).toBe("missing");
  });
});

describe("Kostenprognose", () => {
  it("zählt Rechnungen nicht doppelt und berücksichtigt Nachträge", () => {
    const r = forecastProject([
      { id: "tb", label: "Trockenbau", originalCents: 8000000, currentCents: 8000000, expectedChangeCents: 0,
        contracts: [{ originalNetCents: 7500000, currentNetCents: 7900000, openChangeOrdersCents: 200000, invoicedNetCents: 3000000, approvedNetCents: 2800000, paidGrossCents: 2000000, openPayableGrossCents: 1332000 }] },
      { id: "ma", label: "Maler", originalCents: 4000000, currentCents: 4000000, expectedChangeCents: 0, contracts: [] },
    ]);
    expect(r.rows[0].approvedChangeCents).toBe(400000);
    expect(r.rows[0].forecastCents).toBe(8100000);
    expect(r.rows[1].forecastCents).toBe(4000000);
    expect(r.totals.forecastCents).toBe(12100000);
    expect(r.totals.varianceCents).toBe(100000);
  });
});

describe("Matching", () => {
  it("bewertet nachvollziehbar", () => {
    const s = scoreContractor({ id: "x", name: "X", tradeIds: ["tb"], lat: 51.22, lng: 6.77, serviceRadiusKm: 80, minOrderCents: 1000000, maxOrderCents: 50000000,
      availableFrom: "2026-01-01", verified: true, certificationCount: 2, referenceCount: 3, previousContractsWithClient: 1 },
      { tradeId: "tb", parentTradeId: null, lat: 51.23, lng: 6.78, volumeCents: 7500000, startDate: "2026-03-01" });
    expect(s.eligible).toBe(true);
    expect(s.score).toBeGreaterThan(80);
    expect(s.reasons).toHaveLength(7);
  });
});

describe("Rollen", () => {
  it("trennt Prüfung und Zahlungsfreigabe", () => {
    expect(can("site_manager", "invoice.approve.technical")).toBe(true);
    expect(can("site_manager", "invoice.release_payment")).toBe(false);
    expect(can("viewer", "tender.manage")).toBe(false);
  });
});
