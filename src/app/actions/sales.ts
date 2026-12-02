"use server";
import { withActor, str } from "./_util";
import { invalid } from "@/lib/errors";
import { parseEuroToCents, parseQuantity } from "@/lib/money";
import {
  cancelBuyerRequest, createMabvPlan, issueInstallment, recordBuyerPayment, saveUnit, setMilestoneReached,
  setProjectPrerequisites, updatePlanGrouping, type UnitInput,
} from "@/modules/sales/service";

const dateOrNull = (fd: FormData, k: string) => {
  const v = str(fd, k);
  if (!v) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw invalid("Ungültiges Datum.");
  return v;
};

export async function setPrerequisitesAction(projectId: string, fd: FormData) {
  return withActor((a) => setProjectPrerequisites(a, projectId, { buildingPermitOn: dateOrNull(fd, "buildingPermitOn"), encumbranceReleaseOn: dateOrNull(fd, "encumbranceReleaseOn") }), "Voraussetzungen gespeichert.");
}

export async function createMabvPlanAction(projectId: string) {
  return withActor((a) => createMabvPlan(a, projectId));
}

export async function updateGroupingAction(projectId: string, fd: FormData) {
  return withActor(async (a) => {
    const g: Record<string, number> = {};
    for (const [k, v] of fd.entries()) if (k.startsWith("g_")) g[k.slice(2)] = Number(v);
    await updatePlanGrouping(a, projectId, g);
  }, "Ratenbündelung gespeichert.");
}

export async function setMilestoneAction(milestoneId: string, fd: FormData) {
  return withActor((a) => setMilestoneReached(a, milestoneId, dateOrNull(fd, "reachedOn"), str(fd, "confirmedBy").slice(0, 200) || null));
}
export async function resetMilestoneAction(milestoneId: string) {
  return withActor((a) => setMilestoneReached(a, milestoneId, null, null));
}

export async function saveUnitAction(projectId: string, unitId: string | null, fd: FormData) {
  return withActor(async (a) => {
    const label = str(fd, "label").slice(0, 40);
    if (!label) throw invalid("Bitte eine Bezeichnung angeben (z. B. „WE 03“).");
    const money = (k: string) => { const v = str(fd, k); if (!v) return null; const c = parseEuroToCents(v); if (c == null || c < 0) throw invalid(`Ungültiger Betrag „${v}“.`); return c; };
    const qty = (k: string) => { const v = str(fd, k); if (!v) return null; const q = parseQuantity(v); if (q == null) throw invalid(`Ungültige Zahl „${v}“.`); return q; };
    const status = str(fd, "status") as UnitInput["status"];
    if (!["available", "reserved", "sold"].includes(status)) throw invalid("Ungültiger Status.");
    const sec = (str(fd, "consumerSecurity") || "withhold") as UnitInput["consumerSecurity"];
    if (!["withhold", "guarantee", "none"].includes(sec)) throw invalid("Ungültige Sicherheit.");
    const email = str(fd, "buyerEmail");
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw invalid("Ungültige E-Mail-Adresse.");
    const input: UnitInput = {
      label, unitType: str(fd, "unitType") || "wohnung", floor: str(fd, "floor") || null, areaM2: qty("areaM2"), rooms: qty("rooms"),
      listPriceCents: money("listPrice"), status, buyerName: str(fd, "buyerName").slice(0, 200) || null, buyerEmail: email || null,
      buyerAddress: str(fd, "buyerAddress").slice(0, 500) || null, buyerIsConsumer: str(fd, "buyerIsConsumer") === "1",
      purchasePriceCents: money("purchasePrice"), contractSignedOn: dateOrNull(fd, "contractSignedOn"), notary: str(fd, "notary").slice(0, 200) || null,
      deedNo: str(fd, "deedNo").slice(0, 60) || null, priorityNoticeOn: dateOrNull(fd, "priorityNoticeOn"), consumerSecurity: sec,
      note: str(fd, "note").slice(0, 2000) || null,
    };
    return saveUnit(a, projectId, unitId, input);
  }, "Einheit gespeichert.");
}

export async function issueInstallmentAction(projectId: string, installmentNo: number, fd: FormData) {
  const r = await withActor(async (a) => {
    const issuedOn = dateOrNull(fd, "issuedOn") ?? new Date().toISOString().slice(0, 10);
    const r = await issueInstallment(a, projectId, installmentNo, { issuedOn, dueDays: Number(str(fd, "dueDays") || 14) });
    const msg = `${r.created.length} Zahlungsaufforderung(en) erstellt.` + (r.skipped.length ? ` Übersprungen: ${r.skipped.map((s) => `${s.label} (${s.reason})`).join("; ")}.` : "");
    if (!r.created.length && r.skipped.length) throw invalid(msg);
    return msg;
  });
  return r.ok ? { ...r, message: r.data } : r;
}

export async function recordBuyerPaymentAction(requestId: string, fd: FormData) {
  return withActor(async (a) => {
    const c = parseEuroToCents(str(fd, "amount"));
    if (c == null) throw invalid("Ungültiger Betrag.");
    const paidOn = dateOrNull(fd, "paidOn");
    if (!paidOn) throw invalid("Bitte ein Zahlungsdatum angeben.");
    await recordBuyerPayment(a, requestId, c, paidOn);
  }, "Zahlungseingang erfasst.");
}

export async function cancelBuyerRequestAction(requestId: string) {
  return withActor((a) => cancelBuyerRequest(a, requestId));
}
