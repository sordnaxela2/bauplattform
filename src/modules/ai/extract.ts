import type { Answers, Question } from "@/modules/questionnaire/engine";

/** Reine Funktionen ohne Server-Abhängigkeiten (unit-testbar). */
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

