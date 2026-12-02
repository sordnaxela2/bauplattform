import { describe, expect, it } from "vitest";
import { MABV_DEFAULT, installments, installmentAmount, requestAmount, validatePlan } from "@/modules/sales/mabv";

describe("MaBV-Ratenplan", () => {
  it("Standardplan ergibt 100 % in 7 Raten", () => {
    expect(validatePlan(MABV_DEFAULT)).toEqual([]);
    const inst = installments(MABV_DEFAULT.map((m) => ({ ...m, reachedOn: null })));
    expect(inst).toHaveLength(7);
    expect(inst.map((i) => i.shareBp)).toEqual([3000, 2800, 1190, 1330, 490, 840, 350]);
    expect(inst.at(-1)!.cumulativeBp).toBe(10000);
  });
  it("Summe der Raten entspricht exakt dem Kaufpreis (Rundung über kumulierte Anteile)", () => {
    const price = 412_345_67; // 412.345,67 €
    const inst = installments(MABV_DEFAULT.map((m) => ({ ...m, reachedOn: null })));
    const total = inst.reduce((a, i) => a + installmentAmount(price, i.cumulativeBp, i.shareBp), 0);
    expect(total).toBe(price);
  });
  it("§ 650m BGB: 5 % Einbehalt bei der ersten Rate, fällig mit der letzten", () => {
    const price = 400_000_00;
    const inst = installments(MABV_DEFAULT.map((m) => ({ ...m, reachedOn: null })));
    const first = requestAmount({ priceCents: price, inst: inst[0], firstNo: 1, lastNo: 7, consumer: true, security: "withhold" });
    expect(first).toEqual({ grossCents: 120_000_00, securityWithheldCents: 20_000_00, amountCents: 100_000_00 });
    const last = requestAmount({ priceCents: price, inst: inst[6], firstNo: 1, lastNo: 7, consumer: true, security: "withhold" });
    expect(last.amountCents).toBe(14_000_00 + 20_000_00);
    const biz = requestAmount({ priceCents: price, inst: inst[0], firstNo: 1, lastNo: 7, consumer: false, security: "withhold" });
    expect(biz.securityWithheldCents).toBe(0);
  });
  it("Rate gilt erst als erreicht, wenn alle Bauabschnitte erreicht sind", () => {
    const ms = MABV_DEFAULT.map((m) => ({ ...m, reachedOn: m.code === "dach" || m.code === "heizung" ? "2026-11-01" : null }));
    const r3 = installments(ms).find((i) => i.no === 3)!;
    expect(r3.reached).toBe(false);
  });
});
