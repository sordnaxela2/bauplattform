import type { Answers, Question } from "@/modules/questionnaire/engine";
import { BRAND } from "@/lib/brand";

/** Reine Funktionen ohne Server-Abhängigkeiten (unit-testbar). */
export const TIMING_KEYS = ["asap", "1-3m", "3m+", "date", "flexible"];
export const PROPERTY_KEYS = ["einfamilienhaus", "mehrfamilienhaus", "eigentumswohnung", "buerogebaeude", "gewerbe", "hotel", "logistik", "industrie", "einzelhandel", "oeffentlich", "sonstige"];
export const KIND_KEYS = ["neubau", "sanierung", "kernsanierung", "modernisierung", "umbau", "erweiterung", "instandhaltung", "energetisch", "einzelgewerk", "gesamtprojekt", "sonstiges"];

/**
 * Anleitung für den eigenen KI-Assistenten (ChatGPT, Claude, …): Der Assistent fragt nach und liefert am Ende
 * einen JSON-Block, den der Nutzer in den Auftragsassistenten einfügt. Das Ergebnis wird serverseitig geprüft.
 */
export function ownAiPrompt(trades: { key: string; name: string }[]) {
  return `Du hilfst mir, einen Handwerker- bzw. Bauauftrag für die Plattform ${BRAND.name} vorzubereiten.
Stelle mir nacheinander kurze Fragen (immer nur eine Frage pro Nachricht), bis du Folgendes weißt:
- welche Leistung(en) ich brauche (nur Schlüssel aus der Liste unten, höchstens 5)
- Postleitzahl und Ort
- Art der Immobilie und des Vorhabens
- was genau gemacht werden soll, mit Maßen und Mengen (Flächen in m², Längen in m, Raumhöhe, Anzahl), Zustand, Material, Besonderheiten wie Etage oder Zugang
- wann begonnen werden soll
Erfinde nichts. Wenn ich etwas nicht weiß, schreibe das so in die Beschreibung. Keine Namen, E-Mail-Adressen oder Telefonnummern. Keine Preise.

Wenn du alles hast, antworte NUR mit einem Codeblock in genau diesem Format:
BAUPLATTFORM-AUFTRAG
{"leistungen":["<schlüssel>"],"plz":"12345","ort":"...","objekt":"<${PROPERTY_KEYS.join("|")}>","vorhaben":"<${KIND_KEYS.join("|")}>","beginn":"<${TIMING_KEYS.filter((k) => k !== "date").join("|")}>","titel":"kurzer Titel","beschreibung":"ausführliche Beschreibung mit allen Maßen und Details"}

Leistungen (Schlüssel = Name):
${trades.map((t) => `${t.key} = ${t.name}`).join("\n")}`;
}

/** Liest den eingefügten Block. Liefert nur bekannte Schlüssel und Werte; alles andere wird verworfen. */
export function parseOwnAiResult(raw: string, trades: { id: string; key: string }[]) {
  const m = raw.slice(0, 20_000).match(/\{[\s\S]*\}/);
  if (!m) return null;
  let r: Record<string, unknown>;
  try { const v = JSON.parse(m[0]); if (!v || typeof v !== "object" || Array.isArray(v)) return null; r = v as Record<string, unknown>; } catch { return null; }
  const str = (k: string, max = 200) => (typeof r[k] === "string" ? (r[k] as string).trim().slice(0, max) : "");
  const keys = Array.isArray(r.leistungen) ? (r.leistungen as unknown[]).filter((x): x is string => typeof x === "string") : [];
  const tradeIds = [...new Set(keys.map((k) => trades.find((t) => t.key === k)?.id).filter((x): x is string => !!x))].slice(0, 5);
  if (!tradeIds.length) return null;
  const pick = (v: string, list: string[]) => (list.includes(v) ? v : undefined);
  return {
    tradeIds,
    title: str("titel", 140) ? stripContactData(str("titel", 140)) : undefined,
    description: str("beschreibung", 5000) ? stripContactData(str("beschreibung", 5000)) : undefined,
    postalCode: /^\d{5}$/.test(str("plz")) ? str("plz") : undefined,
    city: str("ort", 80).replace(/[^\p{L} .-]/gu, "") || undefined,
    propertyType: pick(str("objekt"), PROPERTY_KEYS),
    projectKind: pick(str("vorhaben"), KIND_KEYS),
    timing: pick(str("beginn"), TIMING_KEYS.filter((k) => k !== "date")),
  };
}
/** Entfernt Kontaktdaten aus öffentlich sichtbarem Text. */
export function stripContactData(text: string) {
  return text.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[entfernt]").replace(/(\+49|0)[\d\s/()-]{8,}\d/g, "[entfernt]");
}

/** Regelbasierte Extraktion ohne KI (Testbetrieb): Zahlen mit Einheiten, PLZ, Zeitangaben. */
export function mockExtract(text: string, questionnaires: { tradeId: string; questions: Question[] }[]) {
  const t = text.toLowerCase();
  const answers: Record<string, Answers> = {};
  const area = [...t.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:m²|m2|qm|quadratmeter)/g)].map((m) => m[1].replace(",", "."));
  const length = [...t.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:m|meter)(?![²2\w])/g)].map((m) => m[1].replace(",", "."));
  for (const qn of questionnaires) {
    const a: Answers = {};
    const a2 = [...area], l2 = [...length];
    for (const q of qn.questions) {
      if (q.type !== "number") continue;
      if (q.unit === "m²" && a2.length) a[q.key] = a2.shift()!;
      else if (q.unit === "m" && l2.length) a[q.key] = l2.shift()!;
    }
    // Mehrfachauswahl: Optionen, deren Bezeichnung im Text vorkommt
    for (const q of qn.questions) {
      if (q.type !== "multi_choice" && q.type !== "single_choice") continue;
      const hits = q.options.filter((o) => o.label.split(/[\s/,()-]+/).some((w) => w.length >= 5 && t.includes(w.toLowerCase().slice(0, -1))));
      if (!hits.length) continue;
      a[q.key] = q.type === "multi_choice" ? hits.map((h) => h.value) : hits[0].value;
    }
    answers[qn.tradeId] = a;
  }
  const plz = t.match(/\b(\d{5})\b/)?.[1];
  const timing = /sofort|dringend|schnellstmöglich|so schnell|asap|nächste woche/.test(t) ? "asap" : /nächsten monat|in \d+ wochen|bald/.test(t) ? "1-3m" : /nächstes jahr|später|in \d+ monaten/.test(t) ? "3m+" : /flexibel|egal wann/.test(t) ? "flexible" : undefined;
  const propertyType = /einfamilienhaus|efh/.test(t) ? "einfamilienhaus" : /mehrfamilienhaus|mfh/.test(t) ? "mehrfamilienhaus" : /wohnung/.test(t) ? "eigentumswohnung" : /büro/.test(t) ? "buerogebaeude" : undefined;
  return { answers, postalCode: plz, timing, propertyType };
}

