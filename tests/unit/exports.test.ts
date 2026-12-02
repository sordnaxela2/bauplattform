import { describe, it, expect } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { amount, buildXRechnungUbl, checkEInvoiceInput, unitCode, EInvoiceError, type EInvoiceInput } from "@/modules/exports/xrechnung";
import { buildDatevCsv, datevAmount, datevBookingLine, datevHeaderLine, DATEV_COLUMNS, documentField, toWindows1252, type DatevHeader } from "@/modules/exports/datev";
import { buildSepaPain001, isValidIban, sepaText } from "@/modules/exports/sepa";
import { validCertificate, withholdingCheck } from "@/modules/exports/withholding";
import { calculateInvoice } from "@/modules/invoices/calc";

/** Mit XR_OUT=<ordner> werden die Beispiel-XRechnungen geschrieben (für den KoSIT-Validator). */
const dump = (name: string, xml: string) => {
  if (!process.env.XR_OUT) return;
  mkdirSync(process.env.XR_OUT, { recursive: true });
  writeFileSync(join(process.env.XR_OUT, name), xml);
};

const seller = { name: "Trockenbau Demo GmbH", street: "Industriestraße 12", postalCode: "41460", city: "Neuss", vatId: "DE123456789", taxNumber: null, endpointEmail: "rechnung@demo.example", contact: { name: "Thomas Demo", phone: "+49 2131 123456", email: "rechnung@demo.example" } };
const buyer = { name: "Bauträger Demo GmbH", street: "Königsallee 1", postalCode: "40213", city: "Düsseldorf", vatId: "DE987654321", endpointEmail: "eingang@bautraeger.example" };

function progressInput(reverseCharge13b = false): EInvoiceInput {
  // 2. Abschlag: 80 % von 500 m² à 62 €, Nachlass 2 %, Einbehalt 5 %, Vorrechnung abgezogen
  const calc = calculateInvoice({
    lines: [
      { contractItemId: "a", ordinal: "01.001", shortText: "Ständerwand W112", unit: "m²", contractQuantity: "500", unitPriceCents: 6200, previousQuantity: "250", cumulativeQuantity: "400" },
      { contractItemId: "b", ordinal: "01.002", shortText: "Abhangdecke", unit: "m²", contractQuantity: "300", unitPriceCents: 5450, previousQuantity: "0", cumulativeQuantity: "150.5" },
      { contractItemId: "c", ordinal: "01.003", shortText: "Baustelleneinrichtung", unit: "psch", contractQuantity: "1", unitPriceCents: 250000, previousQuantity: "1", cumulativeQuantity: "1" },
    ],
    discountBp: 200, retentionBp: 500, vatBp: 1900, reverseCharge13b, previousCumulativeAfterRetentionCents: 1_500_000,
  });
  const work = calc.lines.reduce((a, l) => a + l.cumulativeNetCents, 0);
  return {
    number: "RE-2026-00002", issueDate: "2026-05-04", dueDate: "2026-06-03", typeCode: "875", buyerReference: "V-2026-0001", contractReference: "V-2026-0001",
    projectReference: "Neubau MFH Demo", precedingInvoice: null, servicePeriod: { start: "2026-04-01", end: "2026-04-30" }, seller, buyer,
    payment: { iban: "DE02120300000000202051", bic: "BYLADEM1001", accountName: seller.name, reference: "RE-2026-00002" },
    paymentTermsNote: "Zahlbar ohne Abzug bis 03.06.2026.", notes: ["2. Abschlagsrechnung (kumulativ)."],
    lines: calc.lines.map((l) => ({ id: l.ordinal, name: l.shortText, quantity: l.cumulativeQuantity, unit: l.unit, unitPriceCents: l.unitPriceCents, netCents: l.cumulativeNetCents })),
    allowances: [
      { reason: "Vertraglicher Nachlass 2 %", cents: work - calc.cumulativeNetCents },
      { reason: "Sicherheitseinbehalt 5 %", cents: calc.retentionCents },
      { reason: "Abzüglich bereits abgerechneter Abschläge", cents: calc.previousNetCents },
    ],
    vatRateBp: 1900, reverseCharge13b, expected: { netCents: calc.periodNetCents, vatCents: calc.vatCents, grossCents: calc.grossCents },
  };
}

describe("XRechnung (UBL)", () => {
  it("bildet die kumulative Abschlagsrechnung summengenau ab", () => {
    const input = progressInput();
    const xml = buildXRechnungUbl(input);
    dump("abschlag.xml", xml);
    expect(xml).toContain("urn:xeinkauf.de:kosit:xrechnung_3.0");
    expect(xml).toContain("<cbc:InvoiceTypeCode>875</cbc:InvoiceTypeCode>");
    expect(xml).toContain(`<cbc:TaxExclusiveAmount currencyID="EUR">${amount(input.expected.netCents)}</cbc:TaxExclusiveAmount>`);
    expect(xml).toContain(`<cbc:PayableAmount currencyID="EUR">${amount(input.expected.grossCents)}</cbc:PayableAmount>`);
    expect(xml).toContain('unitCode="MTK">150.5<');
    expect(xml).toContain('unitCode="LS">1<');
    expect(xml).toContain("Ständerwand W112");
  });

  it("§ 13b UStG: Kategorie AE, 0 % und Befreiungsgrund", () => {
    const xml = buildXRechnungUbl(progressInput(true));
    dump("abschlag-13b.xml", xml);
    expect(xml).toContain("<cbc:ID>AE</cbc:ID><cbc:Percent>0.00</cbc:Percent><cbc:TaxExemptionReasonCode>VATEX-EU-AE</cbc:TaxExemptionReasonCode>");
    expect(xml).toContain('<cbc:TaxAmount currencyID="EUR">0.00</cbc:TaxAmount>');
  });

  it("Stornorechnung mit negativer Menge und Bezug auf die Originalrechnung", () => {
    const xml = buildXRechnungUbl({
      ...progressInput(), number: "RE-2026-00003", typeCode: "384", precedingInvoice: { number: "RE-2026-00002", issueDate: "2026-05-04" },
      lines: [{ id: "1", name: "Stornierung der Rechnung RE-2026-00002", quantity: "-1", unit: "psch", unitPriceCents: 1000000, netCents: -1000000 }],
      allowances: [], expected: { netCents: -1000000, vatCents: -190000, grossCents: -1190000 },
    });
    dump("storno.xml", xml);
    expect(xml).toContain("<cac:BillingReference><cac:InvoiceDocumentReference><cbc:ID>RE-2026-00002</cbc:ID>");
    expect(xml).toContain('<cbc:PayableAmount currencyID="EUR">-11900.00</cbc:PayableAmount>');
  });

  it("bricht bei Summenabweichung ab statt eine falsche E-Rechnung zu erzeugen", () => {
    const input = progressInput();
    expect(() => buildXRechnungUbl({ ...input, expected: { ...input.expected, netCents: input.expected.netCents + 1 } })).toThrow(EInvoiceError);
  });

  it("meldet fehlende Pflichtangaben verständlich", () => {
    const input = progressInput(true);
    const problems = checkEInvoiceInput({ ...input, seller: { ...seller, contact: { ...seller.contact, phone: "" } }, buyer: { ...buyer, vatId: null } });
    expect(problems.join(" ")).toMatch(/Telefonnummer/);
    expect(problems.join(" ")).toMatch(/USt-IdNr. des Leistungsempfängers/);
  });

  it("escaped XML-Sonderzeichen und rechnet Cent ohne Gleitkomma", () => {
    const xml = buildXRechnungUbl({ ...progressInput(), seller: { ...seller, name: "Müller & Söhne <GmbH>" } });
    expect(xml).toContain("Müller &amp; Söhne &lt;GmbH&gt;");
    expect(amount(-5)).toBe("-0.05");
    expect(amount(123456789)).toBe("1234567.89");
    expect(unitCode("m²")).toBe("MTK");
    expect(unitCode("Stk.")).toBe("H87");
    expect(unitCode("unbekannt")).toBe("C62");
  });
});

describe("DATEV-Buchungsstapel", () => {
  const header: DatevHeader = { consultantNo: 1001, clientNo: 1, fiscalYearStart: "2026-01-01", accountLength: 4, from: "2026-05-01", to: "2026-05-31", label: "Test", createdAt: new Date(2026, 5, 1, 8, 0, 0), exportedBy: "Bauplattform", chartOfAccounts: "03" };

  it("Kopfzeile nach EXTF 700 / Buchungsstapel 13", () => {
    const h = datevHeaderLine(header).split(";");
    expect(h.slice(0, 5)).toEqual(['"EXTF"', "700", "21", '"Buchungsstapel"', "13"]);
    expect(h[5]).toBe("20260601080000000");
    expect(h.slice(10, 16)).toEqual(["1001", "1", "20260101", "4", "20260501", "20260531"]);
    expect(h[20]).toBe("0"); // nicht festgeschrieben
    expect(h).toHaveLength(31);
  });

  it("Buchungszeile: Betrag mit Komma, Belegdatum TTMM, alle Spalten vorhanden", () => {
    const line = datevBookingLine({ amountCents: 1752275, debitCredit: "S", account: "3100", contraAccount: "70000", buKey: "9", documentDate: "2026-05-04", documentNo: "RE-2026-00002", text: "Trockenbau; Demo\n1. AR", costCenter1: "1001", serviceDate: "2026-04-30", dueDate: "2026-06-03" }).split(";");
    expect(line).toHaveLength(DATEV_COLUMNS.length);
    expect(line.slice(0, 11)).toEqual(["17522,75", '"S"', '"EUR"', "", "", "", "3100", "70000", '"9"', "0405", '"RE-2026-00002"']);
    expect(line[DATEV_COLUMNS.indexOf("Buchungstext")]).toBe('"Trockenbau Demo 1. AR"');
    expect(line[DATEV_COLUMNS.indexOf("Leistungsdatum")]).toBe("30042026");
    expect(line[DATEV_COLUMNS.indexOf("KOST1 - Kostenstelle")]).toBe('"1001"');
  });

  it("Stornobuchung: negativer Betrag dreht Soll/Haben", () => {
    const line = datevBookingLine({ amountCents: -1190000, debitCredit: "S", account: "3100", contraAccount: "70000", buKey: "9", documentDate: "2026-05-10", documentNo: "RE-2026-00003", text: "Storno" }).split(";");
    expect(line[0]).toBe("11900,00");
    expect(line[1]).toBe('"H"');
  });

  it("lehnt Belege außerhalb des Zeitraums ab und kodiert Windows-1252", () => {
    expect(() => buildDatevCsv(header, [{ amountCents: 100, debitCredit: "S", account: "3100", contraAccount: "70000", buKey: "", documentDate: "2026-06-01", documentNo: "X", text: "" }])).toThrow(/außerhalb/);
    const bytes = toWindows1252("Größe €");
    expect(Array.from(bytes)).toEqual([0x47, 0x72, 0xf6, 0xdf, 0x65, 0x20, 0x80]);
    expect(documentField("RE 2026/001_ä")).toBe("RE2026/001");
    expect(datevAmount(5)).toBe("0,05");
  });
});

describe("SEPA pain.001", () => {
  it("prüft IBANs und erzeugt eine Überweisungsdatei mit Kontrollsumme", () => {
    expect(isValidIban("DE02 1203 0000 0000 2020 51")).toBe(true);
    expect(isValidIban("DE02120300000000202052")).toBe(false);
    const xml = buildSepaPain001({
      messageId: "BP-TEST-1", createdAt: new Date("2026-05-05T10:00:00Z"), executionDate: "2026-05-06", debtorName: "Bauträger Demo GmbH", debtorIban: "DE02120300000000202051",
      transfers: [
        { endToEndId: "RE-2026-00002", amountCents: 1752275, creditorName: "Müller & Söhne", creditorIban: "DE02120300000000202051", remittance: "RE-2026-00002" },
        { endToEndId: "RE-2026-00007", amountCents: 25, creditorName: "Kaya", creditorIban: "DE02120300000000202051", creditorBic: "BYLADEM1001", remittance: "RE-2026-00007" },
      ],
    });
    expect(xml).toContain("urn:iso:std:iso:20022:tech:xsd:pain.001.001.09");
    expect(xml).toContain("<NbOfTxs>2</NbOfTxs><CtrlSum>17523.00</CtrlSum>");
    expect(xml).toContain("<Nm>Mueller + Soehne</Nm>");
    expect(xml).toContain("<ReqdExctnDt><Dt>2026-05-06</Dt></ReqdExctnDt>");
    expect(sepaText("Straße „Ä“", 70)).toBe("Strasse Ae");
  });

  it("verweigert ungültige Empfänger-IBAN", () => {
    expect(() => buildSepaPain001({ messageId: "X", createdAt: new Date(), executionDate: "2026-05-06", debtorName: "A", debtorIban: "DE02120300000000202051", transfers: [{ endToEndId: "1", amountCents: 100, creditorName: "B", creditorIban: "DE00", remittance: "x" }] })).toThrow(/IBAN/);
  });
});

describe("Bauabzugsteuer (§ 48 EStG)", () => {
  const certs = [{ certificateNo: "123", validFrom: "2026-01-01", validUntil: "2026-12-31" }];
  it("erkennt gültige Freistellungsbescheinigungen", () => {
    expect(validCertificate(certs, "2026-06-01")).not.toBeNull();
    expect(validCertificate(certs, "2027-01-01")).toBeNull();
    expect(withholdingCheck({ certs, onDate: "2026-06-01", recipientIsBusiness: true, yearToDateGrossCents: 10_000_000 }).level).toBe("ok");
  });
  it("warnt ohne Bescheinigung oberhalb der Bagatellgrenze, nicht bei Privatkunden", () => {
    expect(withholdingCheck({ certs: [], onDate: "2026-06-01", recipientIsBusiness: true, yearToDateGrossCents: 600_000 }).message).toMatch(/15 %/);
    expect(withholdingCheck({ certs: [], onDate: "2026-06-01", recipientIsBusiness: false, yearToDateGrossCents: 600_000 }).level).toBe("ok");
  });
});
