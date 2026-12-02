import { describe, it, expect } from "vitest";
import { calculateInvoice, quantityFromPercent, type InvoiceLineInput } from "@/modules/invoices/calc";

const base: InvoiceLineInput[] = [
  { contractItemId: "a", ordinal: "01.001", shortText: "Ständerwand", unit: "m²", contractQuantity: "500", unitPriceCents: 6200, previousQuantity: "0", cumulativeQuantity: "0" },
  { contractItemId: "b", ordinal: "01.002", shortText: "Abhangdecke", unit: "m²", contractQuantity: "300", unitPriceCents: 5400, previousQuantity: "0", cumulativeQuantity: "0" },
];

describe("Kumulative Abschlagsrechnung", () => {
  it("1. Abschlag mit Einbehalt und USt", () => {
    const r = calculateInvoice({
      lines: [{ ...base[0], cumulativeQuantity: "250" }, { ...base[1], cumulativeQuantity: "0" }],
      discountBp: 0, retentionBp: 500, vatBp: 1900, reverseCharge13b: false, previousCumulativeAfterRetentionCents: 0,
    });
    expect(r.cumulativeNetCents).toBe(1550000);
    expect(r.retentionCents).toBe(77500);
    expect(r.periodNetCents).toBe(1472500);
    expect(r.vatCents).toBe(279775);
    expect(r.grossCents).toBe(1752275);
  });

  it("2. Abschlag zieht bereits abgerechnete Leistung ab (keine Doppelabrechnung)", () => {
    const r = calculateInvoice({
      lines: [{ ...base[0], previousQuantity: "250", cumulativeQuantity: quantityFromPercent("500", 80) }, { ...base[1], cumulativeQuantity: quantityFromPercent("300", 50) }],
      discountBp: 0, retentionBp: 500, vatBp: 1900, reverseCharge13b: false, previousCumulativeAfterRetentionCents: 1472500,
    });
    // kumuliert: 400×62 + 150×54 = 24.800 + 8.100 = 32.900 € ; −5 % = 31.255 € ; − 14.725 € = 16.530 €
    expect(r.cumulativeNetCents).toBe(3290000);
    expect(r.cumulativeAfterRetentionCents).toBe(3125500);
    expect(r.periodNetCents).toBe(1653000);
    expect(r.lines[0].periodQuantity).toBe("150.000");
  });

  it("Nachlass und § 13b UStG", () => {
    const r = calculateInvoice({
      lines: [{ ...base[0], cumulativeQuantity: "100" }],
      discountBp: 300, retentionBp: 0, vatBp: 1900, reverseCharge13b: true, previousCumulativeAfterRetentionCents: 0,
    });
    expect(r.discountCents).toBe(18600);
    expect(r.periodNetCents).toBe(601400);
    expect(r.vatCents).toBe(0);
    expect(r.grossCents).toBe(601400);
  });

  it("warnt bei Mehrmengen und Mengenkorrekturen", () => {
    const r = calculateInvoice({
      lines: [{ ...base[0], previousQuantity: "300", cumulativeQuantity: "520" }, { ...base[1], previousQuantity: "100", cumulativeQuantity: "90" }],
      discountBp: 0, retentionBp: 0, vatBp: 1900, reverseCharge13b: false, previousCumulativeAfterRetentionCents: 0,
    });
    expect(r.warnings.some((w) => w.includes("Vertragsmenge"))).toBe(true);
    expect(r.warnings.some((w) => w.includes("Korrektur"))).toBe(true);
  });
});
