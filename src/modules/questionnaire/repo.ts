import { asc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import type { BoqRule, Condition, Question } from "./engine";

/** Lädt Fragenkatalog eines Gewerks aus der DB. Ohne eigenen Katalog → generischer Katalog. */
export async function loadQuestionnaire(tradeId: string): Promise<{ questions: Question[]; rules: BoqRule[]; generic: boolean }> {
  const trade = await db.query.trades.findFirst({ where: eq(schema.trades.id, tradeId) });
  if (!trade) throw new Error("Gewerk nicht gefunden");
  let sourceTradeId = tradeId;
  let generic = false;
  if (!trade.hasQuestionnaire) {
    // Unterkategorie → Katalog des übergeordneten Gewerks verwenden, sonst generisch
    const parent = trade.parentId ? await db.query.trades.findFirst({ where: eq(schema.trades.id, trade.parentId) }) : null;
    if (parent?.hasQuestionnaire) sourceTradeId = parent.id;
    else {
      const g = await db.query.trades.findFirst({ where: eq(schema.trades.key, "_generic") });
      if (!g) throw new Error("Generischer Fragenkatalog fehlt (Seed ausführen).");
      sourceTradeId = g.id; generic = true;
    }
  }
  const qs = await db.select().from(schema.questionTemplates)
    .where(eq(schema.questionTemplates.tradeId, sourceTradeId)).orderBy(asc(schema.questionTemplates.sortOrder));
  const active = qs.filter((q) => q.active);
  const ids = active.map((q) => q.id);
  const opts = ids.length ? await db.select().from(schema.questionOptions).where(inArray(schema.questionOptions.questionId, ids)).orderBy(asc(schema.questionOptions.sortOrder)) : [];
  const conds = ids.length ? await db.select().from(schema.conditionalRules).where(inArray(schema.conditionalRules.questionId, ids)) : [];
  const questions: Question[] = active.map((q) => {
    const groups = new Map<number, Condition[]>();
    for (const c of conds.filter((c) => c.questionId === q.id)) {
      if (!groups.has(c.groupNo)) groups.set(c.groupNo, []);
      groups.get(c.groupNo)!.push({ key: c.dependsOnKey, op: c.operator, value: c.value });
    }
    return {
      id: q.id, key: q.key, label: q.label, help: q.help, type: q.type, unit: q.unit, required: q.required,
      allowUnknown: q.allowUnknown, technicalSensitive: q.technicalSensitive, minValue: q.minValue, maxValue: q.maxValue,
      sortOrder: q.sortOrder, visibleIf: [...groups.values()],
      options: opts.filter((o) => o.questionId === q.id).map((o) => ({ value: o.value, label: o.label, help: o.help, icon: o.icon })),
    };
  });
  const rules = (await db.select().from(schema.boqGenerationRules).where(eq(schema.boqGenerationRules.tradeId, sourceTradeId)))
    .map((r) => ({ key: r.key, sectionTitle: r.sectionTitle, shortText: r.shortText, longText: r.longText, unit: r.unit,
      quantityExpr: r.quantityExpr, condition: r.condition, textAppend: r.textAppend, isOptional: r.isOptional, sortOrder: r.sortOrder }));
  return { questions, rules, generic };
}
