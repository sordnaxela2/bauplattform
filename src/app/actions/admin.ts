"use server";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { withActor, str } from "./_util";
import { requireUserAction } from "@/lib/authz";
import { forbidden, invalid } from "@/lib/errors";
import { audit } from "@/lib/audit";

async function admin() { const u = await requireUserAction(); if (!u.isPlatformAdmin) throw forbidden(); return u; }

export async function toggleTradeAction(tradeId: string, active: boolean) {
  return withActor(async (a) => { await admin(); await db.update(schema.trades).set({ active }).where(eq(schema.trades.id, tradeId)); await audit(db, { orgId: a.orgId, userId: a.userId, action: "admin.trade_toggled", entity: "trade", entityId: tradeId, data: { active } }); });
}
export async function updateQuestionAction(questionId: string, fd: FormData) {
  return withActor(async (a) => {
    await admin();
    const labelText = str(fd, "label");
    if (labelText.length < 3) throw invalid("Fragetext zu kurz.");
    await db.update(schema.questionTemplates).set({ label: labelText.slice(0, 300), help: str(fd, "help").slice(0, 1000) || null, required: fd.get("required") === "on", active: fd.get("active") === "on", allowUnknown: fd.get("allowUnknown") === "on" }).where(eq(schema.questionTemplates.id, questionId));
    await audit(db, { orgId: a.orgId, userId: a.userId, action: "admin.question_updated", entity: "question", entityId: questionId });
  }, "Gespeichert. Gilt für neue Antworten; bestehende Entwürfe behalten ihre Antworten.");
}
