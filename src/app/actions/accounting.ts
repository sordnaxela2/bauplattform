"use server";
import { withActor, str } from "./_util";
import { invalid } from "@/lib/errors";
import { saveAccountingSettings } from "@/modules/accounting/service";

export async function saveAccountingSettingsAction(fd: FormData) {
  return withActor(async (a) => {
    const int = (k: string) => { const v = str(fd, k); if (!v) return null; if (!/^\d+$/.test(v)) throw invalid(`„${v}“ ist keine gültige Nummer.`); return Number(v); };
    const chart = str(fd, "chart") === "SKR04" ? "SKR04" : "SKR03";
    await saveAccountingSettings(a, {
      chart, consultantNo: int("consultantNo"), clientNo: int("clientNo"), accountLength: int("accountLength") ?? 4, fiscalYearStartMonth: Math.min(12, Math.max(1, int("fyStart") ?? 1)),
      expenseAccount: str(fd, "expenseAccount"), expenseAccount13b: str(fd, "expenseAccount13b"), revenueAccount: str(fd, "revenueAccount"), revenueAccount13b: str(fd, "revenueAccount13b"),
      firstCreditorNo: int("firstCreditorNo") ?? 70001, firstDebtorNo: int("firstDebtorNo") ?? 10001,
    });
  }, "Einstellungen gespeichert.");
}
