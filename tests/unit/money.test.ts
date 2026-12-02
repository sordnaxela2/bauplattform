import { describe, it, expect } from "vitest";
import { lineTotal, percentOf, parseEuroToCents, parseQuantity, formatEUR } from "@/lib/money";

describe("money", () => {
  it("rechnet ohne Floating-Point-Fehler", () => {
    expect(0.1 + 0.2).not.toBe(0.3);
    expect(lineTotal("0.1", 10) + lineTotal("0.2", 10)).toBe(3);
    expect(lineTotal("450", 8500)).toBe(3825000);
    expect(lineTotal("12.345", 4799)).toBe(59244); // 59243,655 → 59244
  });
  it("rundet kaufmännisch", () => {
    expect(percentOf(1050, 1900)).toBe(200); // 199,5 → 200
    expect(percentOf(1049, 1900)).toBe(199);
    expect(percentOf(100000, 500)).toBe(5000);
  });
  it("parst deutsche Eingaben", () => {
    expect(parseEuroToCents("1.234,56")).toBe(123456);
    expect(parseEuroToCents("1234.56")).toBe(123456);
    expect(parseEuroToCents("85 €")).toBe(8500);
    expect(parseEuroToCents("abc")).toBeNull();
    expect(parseQuantity("1.234,5")).toBe("1234.500");
  });
  it("formatiert Euro", () => {
    expect(formatEUR(3825000).replace(/\s/g, " ")).toBe("38.250,00 €");
  });
});
