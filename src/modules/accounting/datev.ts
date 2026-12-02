/**
 * DATEV-Format (EXTF, Formatversion 700) – Buchungsstapel (Kategorie 21, Version 13). Reine Funktionen.
 * Datei: Windows-1252, Trennzeichen „;“, Texte in Anführungszeichen, Dezimalkomma ohne Tausenderpunkt, CRLF.
 * Hinweis: Kontenzuordnung und BU-Schlüssel vor dem ersten Import mit der Steuerberatung abstimmen.
 */
import { D, type Cents } from "@/lib/money";

export type Chart = "SKR03" | "SKR04";
/** Standardkonten. Fremdleistungen/§ 13b-Automatikkonten, Erlöse 19 % (Automatikkonto) und Erlöse § 13b. */
export const DEFAULT_ACCOUNTS: Record<Chart, { expense: string; expense13b: string; revenue: string; revenue13b: string }> = {
  SKR03: { expense: "3100", expense13b: "3120", revenue: "8400", revenue13b: "8337" },
  SKR04: { expense: "5900", expense13b: "5920", revenue: "4400", revenue13b: "4337" },
};
/** BU-Schlüssel für Vorsteuer (Aufwandskonto ohne Automatik). */
export const BU_VORSTEUER: Record<number, string> = { 1900: "9", 700: "8" };

export type DatevHeader = { consultantNo: number; clientNo: number; fiscalYearStart: string; accountLength: number; from: string; to: string; label: string; chart: Chart; createdAt: Date };
export type DatevRow = {
  amountCents: Cents; debitCredit: "S" | "H"; account: string; contraAccount: string; buKey: string; docDate: string; docNo: string; docNo2: string;
  text: string; kost1: string; kost2: string; infos?: [string, string][];
};

const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
const ymd = (iso: string) => iso.replace(/-/g, "").slice(0, 8);
const ts = (d: Date) => {
  const p = (n: number, l = 2) => String(n).padStart(l, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}${p(d.getMilliseconds(), 3)}`;
};
export const datevAmount = (c: Cents) => D(Math.abs(c)).div(100).toFixed(2).replace(".", ",");
/** Belegdatum im Format TTMM (Jahr ergibt sich aus dem Stapelzeitraum). */
export const ttmm = (iso: string) => `${iso.slice(8, 10)}${iso.slice(5, 7)}`;
/** Fälligkeit für Belegfeld 2 im Format TTMMJJ (OPOS). */
export const ttmmjj = (iso: string) => `${iso.slice(8, 10)}${iso.slice(5, 7)}${iso.slice(2, 4)}`;
/** Belegfeld 1: max. 36 Zeichen, erlaubt sind Buchstaben, Ziffern und $ & % * + - / */
export const belegfeld = (s: string) => s.replace(/[^A-Za-z0-9$&%*+\-/]/g, "").slice(0, 36);

export const COLUMNS = [
  "Umsatz (ohne Soll/Haben-Kz)", "Soll/Haben-Kennzeichen", "WKZ Umsatz", "Kurs", "Basis-Umsatz", "WKZ Basis-Umsatz", "Konto", "Gegenkonto (ohne BU-Schlüssel)",
  "BU-Schlüssel", "Belegdatum", "Belegfeld 1", "Belegfeld 2", "Skonto", "Buchungstext", "Postensperre", "Diverse Adressnummer", "Geschäftspartnerbank",
  "Sachverhalt", "Zinssperre", "Beleglink",
  ...[1, 2, 3, 4, 5, 6, 7, 8].flatMap((n) => [`Beleginfo - Art ${n}`, `Beleginfo - Inhalt ${n}`]),
  "KOST1 - Kostenstelle", "KOST2 - Kostenstelle", "Kost-Menge",
];

export function buildBuchungsstapel(h: DatevHeader, rows: DatevRow[]): string {
  const header = [
    q("EXTF"), "700", "21", q("Buchungsstapel"), "13", ts(h.createdAt), "", q("RE"), q(""), q(""), String(h.consultantNo), String(h.clientNo),
    ymd(h.fiscalYearStart), String(h.accountLength), ymd(h.from), ymd(h.to), q(h.label.slice(0, 30)), q(""), "1", "0", "0", q("EUR"),
    "", q(""), "", "", q(h.chart === "SKR04" ? "04" : "03"), "", "", q(""), q(""),
  ].join(";");
  const lines = rows.map((r) => {
    const infos = r.infos ?? [];
    const infoCells = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => (infos[i] ? [q(infos[i][0].slice(0, 20)), q(infos[i][1].slice(0, 210))] : [q(""), q("")]));
    return [
      datevAmount(r.amountCents), q(r.debitCredit), q("EUR"), "", "", q(""), r.account, r.contraAccount, q(r.buKey), ttmm(r.docDate), q(belegfeld(r.docNo)), q(r.docNo2.slice(0, 12)),
      "", q(r.text.replace(/[\r\n;]+/g, " ").slice(0, 60)), "", q(""), "", "", "", q(""), ...infoCells, q(r.kost1.slice(0, 36)), q(r.kost2.slice(0, 36)), "",
    ].join(";");
  });
  return [header, COLUMNS.map(q).join(";"), ...lines].join("\r\n") + "\r\n";
}

const CP1252_EXTRA: Record<string, number> = {
  "€": 0x80, "‚": 0x82, "ƒ": 0x83, "„": 0x84, "…": 0x85, "†": 0x86, "‡": 0x87, "ˆ": 0x88, "‰": 0x89, "Š": 0x8a, "‹": 0x8b, "Œ": 0x8c, "Ž": 0x8e,
  "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97, "˜": 0x98, "™": 0x99, "š": 0x9a, "›": 0x9b, "œ": 0x9c, "ž": 0x9e, "Ÿ": 0x9f,
};
/** Kodierung nach Windows-1252 (DATEV-Standard); nicht darstellbare Zeichen werden zu „?“. */
export function toCp1252(s: string): Uint8Array {
  const out: number[] = [];
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (c < 0x80 || (c >= 0xa0 && c <= 0xff)) out.push(c);
    else out.push(CP1252_EXTRA[ch] ?? 0x3f);
  }
  return Uint8Array.from(out);
}
