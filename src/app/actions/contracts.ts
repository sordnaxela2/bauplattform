"use server";
import { withActor, str } from "./_util";
import { invalid } from "@/lib/errors";
import { parseEuroToCents, parseQuantity } from "@/lib/money";
import { createChangeOrder, decideChangeOrder } from "@/modules/contracts/service";
import { createProgressInvoice, updateInvoiceDraft, submitInvoice, decideInvoice, recordPayment, cancelInvoice } from "@/modules/invoices/service";

export async function createChangeOrderAction(contractId: string, fd: FormData) {
  return withActor(async (a) => {
    const qty = parseQuantity(str(fd, "quantity"));
    const price = parseEuroToCents(str(fd, "unitPrice"));
    if (qty == null) throw invalid("Ungültige Menge.");
    if (price == null) throw invalid("Ungültiger Einheitspreis.");
    await createChangeOrder(a, contractId, {
      title: str(fd, "title").slice(0, 200), description: str(fd, "description").slice(0, 5000), reason: str(fd, "reason").slice(0, 2000),
      affectedContractItemId: str(fd, "affected") || null, unit: str(fd, "unit") || "psch", quantity: qty, unitPriceCents: price,
      scheduleImpactDays: Number(str(fd, "days") || 0) || 0,
    });
  }, "Nachtrag eingereicht.");
}
export async function decideChangeOrderAction(changeOrderId: string, approve: boolean, fd: FormData) {
  return withActor((a) => decideChangeOrder(a, changeOrderId, approve, str(fd, "note")));
}

export async function createInvoiceAction(contractId: string) {
  return withActor(async (a) => (await createProgressInvoice(a, contractId)).id);
}
export async function updateInvoiceDraftAction(invoiceId: string, input: { cumulative?: Record<string, string>; servicePeriodStart?: string | null; servicePeriodEnd?: string | null; type?: "progress" | "final" }) {
  return withActor(async (a) => {
    const cumulative: Record<string, string> = {};
    for (const [k, v] of Object.entries(input.cumulative ?? {})) {
      const q = parseQuantity(v || "0");
      if (q == null || Number(q) < 0) throw invalid(`Ungültige Menge „${v}“.`);
      cumulative[k] = q;
    }
    if (input.type && input.type !== "progress" && input.type !== "final") throw invalid("Ungültiger Rechnungstyp.");
    await updateInvoiceDraft(a, invoiceId, { ...input, cumulative });
  });
}
export async function submitInvoiceAction(invoiceId: string) { return withActor((a) => submitInvoice(a, invoiceId), "Rechnung eingereicht."); }
export async function decideInvoiceAction(invoiceId: string, stage: "technical" | "commercial" | "payment_release", decision: "approved" | "rejected" | "returned", fd: FormData) {
  return withActor(async (a) => {
    if (!["technical", "commercial", "payment_release"].includes(stage) || !["approved", "rejected", "returned"].includes(decision)) throw invalid("Ungültiger Prüfschritt.");
    await decideInvoice(a, invoiceId, stage, decision, { note: str(fd, "note") || undefined });
  });
}
export async function recordPaymentAction(invoiceId: string, fd: FormData) {
  return withActor(async (a) => {
    const c = parseEuroToCents(str(fd, "amount"));
    if (c == null) throw invalid("Ungültiger Betrag.");
    const paidOn = str(fd, "paidOn");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn)) throw invalid("Bitte ein Zahlungsdatum angeben.");
    await recordPayment(a, invoiceId, { amountCents: c, paidOn, reference: str(fd, "reference") || undefined });
  }, "Zahlung erfasst. Hinweis: Die Plattform führt keine Überweisung aus – erfasst wird nur die von Ihnen veranlasste Zahlung.");
}
export async function cancelInvoiceAction(invoiceId: string, fd: FormData) {
  return withActor((a) => cancelInvoice(a, invoiceId, str(fd, "reason")), "Stornorechnung erstellt.");
}
