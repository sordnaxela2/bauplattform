import { describe, it, expect } from "vitest";
import { evaluateExpr } from "@/modules/questionnaire/expr";
import { visibleQuestions, validateAnswers, generateBoqItems, pruneAnswers, UNKNOWN, type Question, type BoqRule } from "@/modules/questionnaire/engine";

const q = (key: string, extra: Partial<Question> = {}): Question => ({
  id: key, key, label: key, help: null, type: "number", unit: null, required: false, allowUnknown: true,
  technicalSensitive: false, minValue: null, maxValue: null, sortOrder: 0, options: [], visibleIf: [], ...extra,
});

const questions: Question[] = [
  q("services", { type: "multi_choice", required: true, sortOrder: 1, options: [
    { value: "walls", label: "Trennwände", help: null, icon: null }, { value: "ceilings", label: "Decken", help: null, icon: null }] }),
  q("wall_length", { sortOrder: 2, unit: "m", required: true, minValue: "0", visibleIf: [[{ key: "services", op: "includes", value: "walls" }]] }),
  q("room_height", { sortOrder: 3, unit: "m", visibleIf: [[{ key: "services", op: "includes", value: "walls" }]] }),
  q("ceiling_area", { sortOrder: 4, unit: "m²", visibleIf: [[{ key: "services", op: "includes", value: "ceilings" }]] }),
  q("fire", { type: "single_choice", sortOrder: 5, technicalSensitive: true, options: [
    { value: "none", label: "Keine", help: null, icon: null }, { value: "ei30", label: "EI 30", help: null, icon: null }] }),
];

const rules: BoqRule[] = [
  { key: "wall", sectionTitle: "Trennwände", shortText: "Ständerwand", longText: "Metallständerwand", unit: "m²",
    quantityExpr: "wall_length * room_height", condition: [[{ key: "services", op: "includes", value: "walls" }]],
    textAppend: { fire: { ei30: "Feuerwiderstand EI 30", __unknown__: "Brandschutzanforderung: vom Auftraggeber zu klären" } }, isOptional: false, sortOrder: 1 },
  { key: "ceiling", sectionTitle: "Decken", shortText: "Abhangdecke", longText: null, unit: "m²",
    quantityExpr: "ceiling_area", condition: [[{ key: "services", op: "includes", value: "ceilings" }]], textAppend: {}, isOptional: false, sortOrder: 2 },
];

describe("Ausdrucksauswertung", () => {
  it("rechnet sicher", () => {
    expect(evaluateExpr("a * b + 2", { a: 12.5, b: "2,75" })?.toString()).toBe("36.375");
    expect(evaluateExpr("max(a, 3) * (b - 1)", { a: 2, b: 3 })?.toString()).toBe("6");
  });
  it("liefert null bei unbekannten Werten", () => {
    expect(evaluateExpr("a * b", { a: 2, b: UNKNOWN })).toBeNull();
    expect(evaluateExpr("a * b", { a: 2 })).toBeNull();
  });
  it("lehnt Code ab", () => {
    expect(() => evaluateExpr("process.exit()", {})).toThrow();
    expect(() => evaluateExpr("a; b", {})).toThrow();
  });
});

describe("Conditional Logic", () => {
  it("zeigt Folgefragen abhängig von Antworten", () => {
    expect(visibleQuestions(questions, {}).map((x) => x.key)).toEqual(["services", "fire"]);
    expect(visibleQuestions(questions, { services: ["walls"] }).map((x) => x.key)).toEqual(["services", "wall_length", "room_height", "fire"]);
    expect(visibleQuestions(questions, { services: ["walls", "ceilings"] }).length).toBe(5);
  });
  it("validiert Pflichtfelder und erlaubt 'Noch nicht bekannt'", () => {
    expect(validateAnswers(questions, {}).map((i) => i.key)).toEqual(["services"]);
    expect(validateAnswers(questions, { services: ["walls"] }).map((i) => i.key)).toEqual(["wall_length"]);
    expect(validateAnswers(questions, { services: ["walls"], wall_length: UNKNOWN })).toEqual([]);
    expect(validateAnswers(questions, { services: ["walls"], wall_length: -1 })[0].key).toBe("wall_length");
  });
  it("entfernt Antworten ausgeblendeter Fragen", () => {
    expect(pruneAnswers(questions, { services: ["ceilings"], wall_length: 10, ceiling_area: 50 })).toEqual({ services: ["ceilings"], ceiling_area: 50 });
  });
});

describe("LV-Generierung", () => {
  it("erzeugt Positionen mit Mengen und Textbausteinen", () => {
    const items = generateBoqItems(rules, { services: ["walls"], wall_length: 40, room_height: 2.75, fire: "ei30" });
    expect(items).toHaveLength(1);
    expect(items[0].quantity).toBe("110.000");
    expect(items[0].longText).toContain("EI 30");
  });
  it("markiert unbekannte Mengen und Anforderungen statt zu raten", () => {
    const items = generateBoqItems(rules, { services: ["walls", "ceilings"], wall_length: 40, room_height: UNKNOWN, fire: UNKNOWN });
    expect(items[0].quantity).toBeNull();
    expect(items[0].longText).toContain("zu klären");
    expect(items[1].quantity).toBeNull();
  });
});
