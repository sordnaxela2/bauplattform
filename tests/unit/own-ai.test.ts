import { describe, expect, it } from "vitest";
import { ownAiPrompt, parseOwnAiResult } from "@/modules/ai/extract";

const trades = [{ id: "t1", key: "trockenbau" }, { id: "t2", key: "maler" }];

describe("Eigenes ChatGPT/Claude: Ergebnis einlesen", () => {
  it("liest den Block und übernimmt nur bekannte Werte", () => {
    const raw = `Hier ist das Ergebnis:\nBAUPLATTFORM-AUFTRAG\n{"leistungen":["trockenbau","unbekannt","trockenbau"],"plz":"50667","ort":"Köln<script>","objekt":"einfamilienhaus","vorhaben":"umbau","beginn":"1-3m","titel":"Trennwand im DG","beschreibung":"Zwei Wände, 9 m, Tel. 0221 1234567"}`;
    const r = parseOwnAiResult(raw, trades)!;
    expect(r.tradeIds).toEqual(["t1"]);
    expect(r.postalCode).toBe("50667");
    expect(r.city).toBe("Kölnscript");
    expect(r.propertyType).toBe("einfamilienhaus");
    expect(r.timing).toBe("1-3m");
    expect(r.description).toContain("[entfernt]");
  });
  it("verwirft ungültige Werte und Blöcke ohne Leistung", () => {
    expect(parseOwnAiResult("kein json", trades)).toBeNull();
    expect(parseOwnAiResult('{"leistungen":["x"]}', trades)).toBeNull();
    const r = parseOwnAiResult('{"leistungen":["maler"],"plz":"123","objekt":"schloss","beginn":"date"}', trades)!;
    expect(r.postalCode).toBeUndefined();
    expect(r.propertyType).toBeUndefined();
    expect(r.timing).toBeUndefined();
  });
  it("Anleitung enthält die Leistungsschlüssel und das Ausgabeformat", () => {
    const p = ownAiPrompt([{ key: "trockenbau", name: "Trockenbau" }]);
    expect(p).toContain("trockenbau = Trockenbau");
    expect(p).toContain("BAUPLATTFORM-AUFTRAG");
  });
});
