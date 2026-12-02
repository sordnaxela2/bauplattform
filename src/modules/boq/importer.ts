/**
 * Import tabellarischer LVs (Excel-Copy-&-Paste als TSV, CSV, XLSX).
 * Spaltenerkennung über Kopfzeile (deutsch/englisch); Titelzeilen = Zeilen ohne Menge/Einheit.
 * GAEB DA XML: siehe gaeb.ts (X83-Import mit Validierung, eingeschränkter Umfang).
 */
import { parseEuroToCents, parseQuantity } from "@/lib/money";

export type ImportedRow =
  | { kind: "section"; title: string }
  | { kind: "item"; ordinal?: string; shortText: string; longText?: string; quantity: string; unit: string; estUnitPriceCents: number | null };

export type ImportResult = { rows: ImportedRow[]; errors: string[]; mapping: Record<string, number> };

const HEADERS: Record<string, RegExp> = {
  ordinal: /^(oz|pos|pos\.|position|positionsnummer|ordnungszahl|nr|nr\.|item)$/i,
  shortText: /^(kurztext|beschreibung|bezeichnung|leistung|text|description|short ?text)$/i,
  longText: /^(langtext|long ?text|details)$/i,
  quantity: /^(menge|qty|quantity|anzahl)$/i,
  unit: /^(einheit|me|unit|eh)$/i,
  price: /^(ep|einheitspreis|unit ?price|preis)$/i,
};

export function splitTable(text: string): string[][] {
  const lines = text.replace(/\r/g, "").split("\n").filter((l) => l.trim().length);
  const delim = lines[0]?.includes("\t") ? "\t" : lines[0]?.includes(";") ? ";" : ",";
  return lines.map((l) => {
    if (delim !== ",") return l.split(delim).map((c) => c.trim().replace(/^"|"$/g, ""));
    const out: string[] = []; let cur = ""; let q = false;
    for (const ch of l) {
      if (ch === '"') q = !q;
      else if (ch === "," && !q) { out.push(cur.trim()); cur = ""; }
      else cur += ch;
    }
    out.push(cur.trim());
    return out;
  });
}

export function parseRows(table: string[][]): ImportResult {
  const errors: string[] = [];
  if (!table.length) return { rows: [], errors: ["Keine Daten gefunden."], mapping: {} };
  const header = table[0].map((h) => h.trim());
  const mapping: Record<string, number> = {};
  header.forEach((h, i) => {
    for (const [k, re] of Object.entries(HEADERS)) if (re.test(h) && mapping[k] === undefined) mapping[k] = i;
  });
  let body = table.slice(1);
  if (mapping.shortText === undefined) {
    // Keine Kopfzeile erkannt → Standardreihenfolge OZ | Kurztext | Menge | Einheit | EP
    Object.assign(mapping, { ordinal: 0, shortText: 1, quantity: 2, unit: 3, price: 4 });
    body = table;
    errors.push("Hinweis: Keine Kopfzeile erkannt. Annahme: OZ | Kurztext | Menge | Einheit | EP.");
  }
  const rows: ImportedRow[] = [];
  body.forEach((cells, idx) => {
    const get = (k: string) => (mapping[k] !== undefined ? (cells[mapping[k]] ?? "").trim() : "");
    const shortText = get("shortText");
    const qtyRaw = get("quantity"); const unit = get("unit");
    if (!shortText && !qtyRaw) return;
    if (!qtyRaw && !unit) { rows.push({ kind: "section", title: shortText || get("ordinal") }); return; }
    const quantity = parseQuantity(qtyRaw);
    if (quantity == null) { errors.push(`Zeile ${idx + 2}: Menge „${qtyRaw}“ ist keine Zahl – übersprungen.`); return; }
    const priceRaw = get("price");
    const price = priceRaw ? parseEuroToCents(priceRaw) : null;
    if (priceRaw && price == null) errors.push(`Zeile ${idx + 2}: Einheitspreis „${priceRaw}“ ungültig – ignoriert.`);
    rows.push({ kind: "item", ordinal: get("ordinal") || undefined, shortText: shortText || "(ohne Kurztext)", longText: get("longText") || undefined, quantity, unit: unit || "psch", estUnitPriceCents: price });
  });
  return { rows, errors, mapping };
}
