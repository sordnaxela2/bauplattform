/**
 * DATEV-Format (EXTF, Version 700) – Buchungsstapel (Formatkategorie 21, Formatversion 13).
 *
 * Reine Funktionen: Kopfzeile, Spaltenüberschriften, Buchungszeilen, Windows-1252-Kodierung.
 * Die Datei wird NICHT festgeschrieben (Festschreibung = 0), damit die Steuerberatung vor der
 * Übernahme prüfen kann. Spaltenreihenfolge nach DATEV-Formatbeschreibung; Import vor Produktivnutzung
 * mit dem DATEV-Prüfprogramm bzw. der Kanzlei testen (siehe docs/DEVELOPER_REQUIREMENTS.md).
 */

export const DATEV_COLUMNS = [
  "Umsatz (ohne Soll/Haben-Kz)", "Soll/Haben-Kennzeichen", "WKZ Umsatz", "Kurs", "Basis-Umsatz", "WKZ Basis-Umsatz", "Konto",
  "Gegenkonto (ohne BU-Schlüssel)", "BU-Schlüssel", "Belegdatum", "Belegfeld 1", "Belegfeld 2", "Skonto", "Buchungstext", "Postensperre",
  "Diverse Adressnummer", "Geschäftspartnerbank", "Sachverhalt", "Zinssperre", "Beleglink",
  ...Array.from({ length: 8 }, (_, i) => [`Beleginfo - Art ${i + 1}`, `Beleginfo - Inhalt ${i + 1}`]).flat(),
  "KOST1 - Kostenstelle", "KOST2 - Kostenstelle", "Kost-Menge", "EU-Land u. UStID (Bestimmung)", "EU-Steuersatz (Bestimmung)",
  "Abw. Versteuerungsart", "Sachverhalt L+L", "Funktionsergänzung L+L", "BU 49 Hauptfunktionstyp", "BU 49 Hauptfunktionsnummer",
  "BU 49 Funktionsergänzung",
  ...Array.from({ length: 20 }, (_, i) => [`Zusatzinformation - Art ${i + 1}`, `Zusatzinformation- Inhalt ${i + 1}`]).flat(),
  "Stück", "Gewicht", "Zahlweise", "Forderungsart", "Veranlagungsjahr", "Zugeordnete Fälligkeit", "Skontotyp", "Auftragsnummer",
  "Buchungstyp", "USt-Schlüssel (Anzahlungen)", "EU-Mitgliedstaat (Anzahlungen)", "Sachverhalt L+L (Anzahlungen)",
  "EU-Steuersatz (Anzahlungen)", "Erlöskonto (Anzahlungen)", "Herkunft-Kz", "Leerfeld", "KOST-Datum", "SEPA-Mandatsreferenz",
  "Skontosperre", "Gesellschaftername", "Beteiligtennummer", "Identifikationsnummer", "Zeichnernummer", "Postensperre bis",
  "Bezeichnung SoBil-Sachverhalt", "Kennzeichen SoBil-Buchung", "Festschreibung", "Leistungsdatum", "Datum Zuord. Steuerperiode",
  "Fälligkeit", "Generalumkehr (GU)", "Steuersatz", "Land", "Abrechnungsreferenz", "BVV-Position", "EU-Mitgliedstaat u. UStID (Ursprung)",
  "EU-Steuersatz (Ursprung)", "Abw. Skontokonto",
] as const;

const COL = Object.fromEntries(DATEV_COLUMNS.map((c, i) => [c, i])) as Record<(typeof DATEV_COLUMNS)[number], number>;

export type DatevHeader = {
  consultantNo: number; clientNo: number;
  fiscalYearStart: string; // YYYY-MM-DD
  accountLength: number;
  from: string; to: string; // YYYY-MM-DD
  label: string;
  createdAt: Date;
  exportedBy: string;
  chartOfAccounts?: string; // "03" / "04"
};

export type DatevBooking = {
  /** Betrag in Cent, vorzeichenbehaftet. Negative Beträge werden mit umgekehrtem Soll/Haben-Kennzeichen ausgegeben. */
  amountCents: number;
  debitCredit: "S" | "H";
  account: string; contraAccount: string; buKey: string;
  documentDate: string; // YYYY-MM-DD
  documentNo: string; // Belegfeld 1 (Rechnungsnummer)
  documentNo2?: string; // Belegfeld 2 (z. B. Fälligkeit DDMMYY)
  text: string;
  costCenter1?: string; costCenter2?: string;
  serviceDate?: string | null; // YYYY-MM-DD
  dueDate?: string | null;
  orderNo?: string;
  info?: { kind: string; content: string }[];
};

const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
const ymd = (d: string) => d.replace(/-/g, "");
const ddmm = (d: string) => `${d.slice(8, 10)}${d.slice(5, 7)}`;
const ddmmyyyy = (d: string) => `${d.slice(8, 10)}${d.slice(5, 7)}${d.slice(0, 4)}`;

export function datevAmount(cents: number): string {
  if (!Number.isSafeInteger(cents) || cents < 0) throw new Error(`Ungültiger Betrag: ${cents}`);
  return `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, "0")}`;
}

/** Belegfeld 1: max. 36 Zeichen, erlaubt sind Buchstaben, Ziffern und $ & % * + - / */
export const documentField = (s: string) => s.replace(/[^A-Za-z0-9$&%*+\-/]/g, "").slice(0, 36);
const text = (s: string, max: number) => s.replace(/[\r\n;]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

function stamp(d: Date): string {
  const p = (n: number, l = 2) => String(n).padStart(l, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}${p(d.getMilliseconds(), 3)}`;
}

export function datevHeaderLine(h: DatevHeader): string {
  if (h.from.slice(0, 4) !== h.to.slice(0, 4)) throw new Error("Ein DATEV-Buchungsstapel darf nur ein Wirtschaftsjahr umfassen.");
  const fields: (string | number)[] = [
    q("EXTF"), 700, 21, q("Buchungsstapel"), 13, stamp(h.createdAt), "", q("BP"), q(text(h.exportedBy, 25)), q(""),
    h.consultantNo, h.clientNo, ymd(h.fiscalYearStart), h.accountLength, ymd(h.from), ymd(h.to), q(text(h.label, 30)), q(""),
    1, 0, 0, q("EUR"), "", q(""), "", "", q(h.chartOfAccounts ?? ""), "", "", q(""), q(""),
  ];
  return fields.join(";");
}

export function datevBookingLine(b: DatevBooking): string {
  const row: string[] = new Array(DATEV_COLUMNS.length).fill("");
  const neg = b.amountCents < 0;
  row[COL["Umsatz (ohne Soll/Haben-Kz)"]] = datevAmount(Math.abs(b.amountCents));
  row[COL["Soll/Haben-Kennzeichen"]] = q(neg ? (b.debitCredit === "S" ? "H" : "S") : b.debitCredit);
  row[COL["WKZ Umsatz"]] = q("EUR");
  row[COL["Konto"]] = b.account;
  row[COL["Gegenkonto (ohne BU-Schlüssel)"]] = b.contraAccount;
  row[COL["BU-Schlüssel"]] = q(b.buKey);
  row[COL["Belegdatum"]] = ddmm(b.documentDate);
  row[COL["Belegfeld 1"]] = q(documentField(b.documentNo));
  row[COL["Belegfeld 2"]] = q(b.documentNo2 ? documentField(b.documentNo2).slice(0, 12) : "");
  row[COL["Buchungstext"]] = q(text(b.text, 60));
  (b.info ?? []).slice(0, 8).forEach((x, i) => {
    row[COL["Beleginfo - Art 1"] + i * 2] = q(text(x.kind, 20));
    row[COL["Beleginfo - Art 1"] + i * 2 + 1] = q(text(x.content, 210));
  });
  row[COL["KOST1 - Kostenstelle"]] = q(text(b.costCenter1 ?? "", 36));
  row[COL["KOST2 - Kostenstelle"]] = q(text(b.costCenter2 ?? "", 36));
  row[COL["Auftragsnummer"]] = q(text(b.orderNo ?? "", 30));
  row[COL["Festschreibung"]] = "0";
  if (b.serviceDate) row[COL["Leistungsdatum"]] = ddmmyyyy(b.serviceDate);
  if (b.dueDate) row[COL["Fälligkeit"]] = ddmmyyyy(b.dueDate);
  return row.join(";");
}

export function buildDatevCsv(h: DatevHeader, bookings: DatevBooking[]): string {
  for (const b of bookings) {
    if (b.documentDate < h.from || b.documentDate > h.to) throw new Error(`Belegdatum ${b.documentDate} (${b.documentNo}) liegt außerhalb des Exportzeitraums.`);
  }
  return [datevHeaderLine(h), DATEV_COLUMNS.join(";"), ...bookings.filter((b) => b.amountCents !== 0).map(datevBookingLine)].join("\r\n") + "\r\n";
}

/** Windows-1252, wie von DATEV-Importen erwartet. Nicht abbildbare Zeichen werden zu "?". */
const CP1252_EXTRA: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89,
  0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95,
  0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f,
};
export function toWindows1252(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  let n = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    out[n++] = c < 0x80 || (c >= 0xa0 && c <= 0xff) ? c : CP1252_EXTRA[c] ?? 0x3f;
  }
  return out.slice(0, n);
}
