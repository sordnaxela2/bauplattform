import { describe, it, expect } from "vitest";
import { sanitizeAiAnswers } from "@/modules/questionnaire/sanitize";
import { mockExtract, stripContactData } from "@/modules/ai/extract";
import { UNKNOWN, type Question } from "@/modules/questionnaire/engine";

const q = (key: string, extra: Partial<Question> = {}): Question => ({
  id: key, key, label: key, help: null, type: "number", unit: null, required: false, allowUnknown: true,
  technicalSensitive: false, minValue: null, maxValue: null, sortOrder: 0, options: [], visibleIf: [], ...extra,
});
const opt = (value: string, label: string) => ({ value, label, help: null, icon: null });
const questions: Question[] = [
  q("services", { type: "multi_choice", options: [opt("walls", "Nichttragende Trennwände"), opt("ceilings", "Abgehängte Decken")] }),
  q("wall_length", { unit: "m", minValue: "0", maxValue: "500" }),
  q("room_height", { unit: "m", minValue: "1", maxValue: "20" }),
  q("ceiling_area", { unit: "m²" }),
  q("fire", { type: "single_choice", allowUnknown: false, options: [opt("none", "Keine"), opt("ei30", "EI 30")] }),
  q("note", { type: "text" }),
];

describe("KI-Antworten bereinigen", () => {
  it("übernimmt nur bekannte Fragen und gültige Werte", () => {
    const out = sanitizeAiAnswers(questions, {
      services: ["walls", "pool"], wall_length: "12,5", room_height: "45", fire: "ei90", unknown_key: "x", note: "a".repeat(500),
    });
    expect(out.services).toEqual(["walls"]);
    expect(out.wall_length).toBe("12.5");
    expect(out.room_height).toBeUndefined(); // außerhalb Min/Max
    expect(out.fire).toBeUndefined(); // keine gültige Option
    expect(out).not.toHaveProperty("unknown_key");
    expect(String(out.note).length).toBe(200);
  });
  it("lässt „Noch nicht bekannt“ nur zu, wenn die Frage es erlaubt", () => {
    expect(sanitizeAiAnswers(questions, { wall_length: UNKNOWN }).wall_length).toBe(UNKNOWN);
    expect(sanitizeAiAnswers(questions, { fire: UNKNOWN }).fire).toBeUndefined();
  });
  it("verwirft Unsinn statt zu raten", () => {
    expect(sanitizeAiAnswers(questions, { wall_length: "zehn", services: "walls; drop table" })).toEqual({});
    expect(sanitizeAiAnswers(questions, null)).toEqual({});
  });
});

describe("Regelbasierte Extraktion (Testbetrieb ohne KI)", () => {
  it("erkennt Maße, PLZ, Termin und Immobilienart", () => {
    const r = mockExtract("Im Einfamilienhaus in 50667 Köln sollen Trennwände eingezogen werden, 9 m lang, dazu 20 m² abgehängte Decke. Gerne sofort.", [{ tradeId: "t", questions }]);
    expect(r.answers.t.wall_length).toBe("9");
    expect(r.answers.t.ceiling_area).toBe("20");
    expect(r.answers.t.services).toEqual(expect.arrayContaining(["walls"]));
    expect(r.postalCode).toBe("50667");
    expect(r.timing).toBe("asap");
    expect(r.propertyType).toBe("einfamilienhaus");
  });
  it("entfernt Kontaktdaten aus der Beschreibung", () => {
    expect(stripContactData("Ruf an: 0221 1234567 oder mail@test.de")).toBe("Ruf an: [entfernt] oder [entfernt]");
  });
});
