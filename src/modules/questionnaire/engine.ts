/**
 * Conditional-Logic-Engine für gewerkspezifische Fragenkataloge.
 * Reine Funktionen: Daten kommen aus der DB (question_templates, question_options, conditional_rules,
 * boq_generation_rules), nichts ist gewerkspezifisch im Frontend verdrahtet.
 */
import Decimal from "decimal.js";
import { evaluateExpr } from "./expr";

export const UNKNOWN = "__unknown__";

export type Answers = Record<string, unknown>;
export type Condition = { key: string; op: string; value?: unknown };

export type Question = {
  id: string; key: string; label: string; help: string | null; type: string; unit: string | null;
  required: boolean; allowUnknown: boolean; technicalSensitive: boolean;
  minValue: string | null; maxValue: string | null; sortOrder: number;
  options: { value: string; label: string; help: string | null; icon: string | null }[];
  /** ODER-verknüpfte Gruppen von UND-verknüpften Bedingungen. Leer = immer sichtbar. */
  visibleIf: Condition[][];
};

export type BoqRule = {
  key: string; sectionTitle: string; shortText: string; longText: string | null; unit: string;
  quantityExpr: string; condition: Condition[][];
  textAppend: Record<string, Record<string, string>>; isOptional: boolean; sortOrder: number;
};

function isAnswered(v: unknown) {
  if (v === undefined || v === null || v === "") return false;
  if (Array.isArray(v)) return v.length > 0;
  return true;
}

export function evalCondition(c: Condition, a: Answers): boolean {
  const v = a[c.key];
  switch (c.op) {
    case "answered": return isAnswered(v) && v !== UNKNOWN;
    case "eq": return v === c.value;
    case "neq": return v !== c.value;
    case "in": return Array.isArray(c.value) && c.value.includes(v);
    case "includes": return Array.isArray(v) ? v.includes(c.value) : v === c.value;
    case "not_includes": return Array.isArray(v) ? !v.includes(c.value) : v !== c.value;
    case "gt": case "gte": case "lt": case "lte": {
      const n = Number(v); const m = Number(c.value);
      if (!isAnswered(v) || v === UNKNOWN || !Number.isFinite(n)) return false;
      return c.op === "gt" ? n > m : c.op === "gte" ? n >= m : c.op === "lt" ? n < m : n <= m;
    }
    default: throw new Error(`Unbekannter Operator ${c.op}`);
  }
}

export function evalGroups(groups: Condition[][], a: Answers): boolean {
  if (!groups.length) return true;
  return groups.some((g) => g.every((c) => evalCondition(c, a)));
}

export function visibleQuestions(questions: Question[], a: Answers): Question[] {
  return [...questions].sort((x, y) => x.sortOrder - y.sortOrder).filter((q) => evalGroups(q.visibleIf, a));
}

/** Antworten auf unsichtbar gewordene Fragen entfernen (z. B. nach Änderung einer Vorfrage). */
export function pruneAnswers(questions: Question[], a: Answers): Answers {
  const visible = new Set(visibleQuestions(questions, a).map((q) => q.key));
  return Object.fromEntries(Object.entries(a).filter(([k]) => visible.has(k)));
}

export type ValidationIssue = { key: string; message: string };

export function validateAnswers(questions: Question[], a: Answers): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  for (const q of visibleQuestions(questions, a)) {
    const v = a[q.key];
    if (v === UNKNOWN) {
      if (!q.allowUnknown) issues.push({ key: q.key, message: "Bitte eine Angabe machen." });
      continue;
    }
    if (!isAnswered(v)) {
      if (q.required) issues.push({ key: q.key, message: "Pflichtangabe fehlt (oder „Noch nicht bekannt“ wählen)." });
      continue;
    }
    if (q.type === "number") {
      const n = Number(String(v).replace(",", "."));
      if (!Number.isFinite(n)) { issues.push({ key: q.key, message: "Bitte eine Zahl eingeben." }); continue; }
      if (q.minValue != null && n < Number(q.minValue)) issues.push({ key: q.key, message: `Mindestens ${q.minValue}${q.unit ? " " + q.unit : ""}.` });
      if (q.maxValue != null && n > Number(q.maxValue)) issues.push({ key: q.key, message: `Höchstens ${q.maxValue}${q.unit ? " " + q.unit : ""}.` });
    }
    if ((q.type === "single_choice") && !q.options.some((o) => o.value === v)) {
      issues.push({ key: q.key, message: "Ungültige Auswahl." });
    }
    if (q.type === "multi_choice") {
      if (!Array.isArray(v) || v.some((x) => !q.options.some((o) => o.value === x))) issues.push({ key: q.key, message: "Ungültige Auswahl." });
    }
  }
  return issues;
}

export type GeneratedItem = {
  ruleKey: string; sectionTitle: string; shortText: string; longText: string; unit: string;
  /** null = Menge noch nicht bekannt (Nutzer muss ergänzen). */
  quantity: string | null; isOptional: boolean; sortOrder: number;
};

export function generateBoqItems(rules: BoqRule[], a: Answers, questions: Question[] = []): GeneratedItem[] {
  const labelFor = (key: string, value: string) =>
    questions.find((q) => q.key === key)?.options.find((o) => o.value === value)?.label ?? value;
  return [...rules].sort((x, y) => x.sortOrder - y.sortOrder)
    .filter((r) => evalGroups(r.condition, a))
    .map((r) => {
      const q = evaluateExpr(r.quantityExpr, a);
      const parts: string[] = [];
      if (r.longText) parts.push(r.longText);
      for (const [key, map] of Object.entries(r.textAppend)) {
        const v = a[key];
        const vals = Array.isArray(v) ? v : [v];
        for (const x of vals) {
          if (typeof x === "string" && map[x]) parts.push(map[x]);
          else if (typeof x === "string" && map["*"]) parts.push(map["*"].replace("{value}", labelFor(key, x)));
        }
        if (v === UNKNOWN && map[UNKNOWN]) parts.push(map[UNKNOWN]);
      }
      return {
        ruleKey: r.key, sectionTitle: r.sectionTitle, shortText: r.shortText, longText: parts.join("\n"),
        unit: r.unit,
        quantity: q == null ? null : q.toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toFixed(3),
        isOptional: r.isOptional, sortOrder: r.sortOrder,
      };
    });
}

/** Anteil beantworteter sichtbarer Fragen (UNKNOWN zählt als offen). */
export function questionnaireCompleteness(questions: Question[], a: Answers) {
  const vis = visibleQuestions(questions, a);
  if (!vis.length) return { answered: 0, total: 0, unknown: 0, pct: 100 };
  let answered = 0, unknown = 0;
  for (const q of vis) {
    const v = a[q.key];
    if (v === UNKNOWN) unknown++;
    else if (isAnswered(v)) answered++;
  }
  return { answered, total: vis.length, unknown, pct: Math.round((answered / vis.length) * 100) };
}
