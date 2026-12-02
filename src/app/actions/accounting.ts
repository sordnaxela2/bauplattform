"use server";
import { withActor, str } from "./_util";
import { invalid } from "@/lib/errors";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { addExemptionCertificate, getAccountingSettings, saveAccountingSettings } from "@/modules/exports/service";

const optInt = (v: string) => (v === "" ? null : /^\d+$/.test(v) ? Number(v) : NaN);

export async function saveAccountingSettingsAction(fd: FormData) {
  return withActor(async (a) => {
    const current = await getAccountingSettings(a.orgId);
    const consultantNo = optInt(str(fd, "consultantNo"));
    const clientNo = optInt(str(fd, "clientNo"));
    if (Number.isNaN(consultantNo) || Number.isNaN(clientNo)) throw invalid("Berater- und Mandantennummer: nur Ziffern.");
    // Kostenstellen nur für eigene Projekte übernehmen
    const projects = await db.select({ id: schema.projects.id }).from(schema.projects).where(eq(schema.projects.organizationId, a.orgId));
    const costCenters: Record<string, string> = {};
    for (const p of projects) {
      const v = str(fd, `kost_${p.id}`);
      if (v) { if (!/^[A-Za-z0-9\-_/]{1,36}$/.test(v)) throw invalid(`Ungültige Kostenstelle „${v}“ (max. 36 Zeichen, Buchstaben/Ziffern).`); costCenters[p.id] = v; }
    }
    await saveAccountingSettings(a, {
      consultantNo, clientNo,
      fiscalYearStartMonth: Number(str(fd, "fiscalYearStartMonth") || 1),
      accountLength: Number(str(fd, "accountLength") || 4),
      chartOfAccounts: str(fd, "chartOfAccounts") === "SKR04" ? "SKR04" : "SKR03",
      expenseAccount: str(fd, "expenseAccount") || current.expenseAccount,
      revenueAccount: str(fd, "revenueAccount") || current.revenueAccount,
      inputVatDeductible: str(fd, "inputVatDeductible") === "1",
      buInputVat: str(fd, "buInputVat"), buInput13b: str(fd, "buInput13b"), buOutputVat: str(fd, "buOutputVat"), buOutput13b: str(fd, "buOutput13b"),
      firstCreditorNo: current.firstCreditorNo, firstDebtorNo: current.firstDebtorNo,
      projectCostCenters: costCenters,
      buyerReference: str(fd, "buyerReference").slice(0, 100) || null,
      invoiceContactName: str(fd, "invoiceContactName").slice(0, 100) || null,
      invoiceContactPhone: str(fd, "invoiceContactPhone").slice(0, 40) || null,
      invoiceContactEmail: str(fd, "invoiceContactEmail").slice(0, 200) || null,
    });
  }, "Einstellungen gespeichert.");
}

export async function addExemptionCertificateAction(fd: FormData) {
  return withActor((a) => addExemptionCertificate(a, {
    certificateNo: str(fd, "certificateNo").slice(0, 60), taxOffice: str(fd, "taxOffice").slice(0, 120), validFrom: str(fd, "validFrom"), validUntil: str(fd, "validUntil"),
  }), "Freistellungsbescheinigung gespeichert.");
}
