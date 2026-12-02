import { UNKNOWN, type Answers, type Question } from "./engine";

/**
 * Bereinigt von einer KI (oder einem externen Assistenten) gelieferte Antworten:
 * nur bekannte Fragen, nur gültige Optionen, Zahlen im erlaubten Bereich, Texte gekürzt.
 * Ungültiges wird verworfen, nicht korrigiert.
 */
export function sanitizeAiAnswers(questions: Question[], raw: Record<string, unknown> | null | undefined): Answers {
  const out: Answers = {};
  if (!raw || typeof raw !== "object") return out;
  for (const q of questions) {
    const v = (raw as Record<string, unknown>)[q.key];
    if (v === undefined || v === null || v === "") continue;
    if (v === UNKNOWN) { if (q.allowUnknown) out[q.key] = UNKNOWN; continue; }
    const opts = new Set(q.options.map((o) => o.value));
    switch (q.type) {
      case "single_choice": if (typeof v === "string" && opts.has(v)) out[q.key] = v; break;
      case "multi_choice": {
        const arr = (Array.isArray(v) ? v : [v]).filter((x): x is string => typeof x === "string" && opts.has(x));
        if (arr.length) out[q.key] = Array.from(new Set(arr));
        break;
      }
      case "boolean": {
        const b = v === true || v === "yes" || v === "ja" ? "yes" : v === false || v === "no" || v === "nein" ? "no" : null;
        if (b) out[q.key] = b;
        break;
      }
      case "number": {
        const s = String(v).trim().replace(",", ".");
        if (!/^\d+(\.\d+)?$/.test(s)) break;
        const n = Number(s);
        if (q.minValue && n < Number(q.minValue)) break;
        if (q.maxValue && n > Number(q.maxValue)) break;
        out[q.key] = s;
        break;
      }
      case "date": if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) out[q.key] = v; break;
      default: if (typeof v === "string" || typeof v === "number") out[q.key] = String(v).slice(0, q.type === "textarea" ? 2000 : 200);
    }
  }
  return out;
}
