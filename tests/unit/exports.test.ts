import { describe, expect, it } from "vitest";
import { buildXRechnung, missingFields, periodLines, unitCode, type XrInvoice } from "@/modules/einvoice/xrechnung";
import { buildBuchungsstapel, toCp1252, ttmm, belegfeld } from "@/modules/accounting/datev";
import { buildPain001, ibanValid, sepaText } from "@/modules/accounting/sepa";

const party = { name: "Muster Bau GmbH", street: "Hauptstr. 1", postalCode: "40210", city: "Düsseldorf", vatId: "DE123456789", taxNumber: null, email: "rechnung@muster.de", phone: "0211 1234", contactName: "Max Muster" };
const base: XrInvoice = {
  number: "RE-2026-00001", typeCode: "326", issueDate: "2026-11-30", dueDate: "2026-12-30", periodStart: "2026-11-01", periodEnd: "2026-11-30", buyerReference: "AU-2026-001",
  contractNumber: "AU-2026-001", projectId: "ABC", projectName: "Wohnpark", precedingInvoice: null, seller: party, buyer: { ...party, name: "Bauträger AG", vatId: "DE987654321" },
  iban: "DE89370400440532013000", bic: null, accountName: "Muster Bau GmbH", lines: [], netCents: 0, vatBp: 1900, vatCents: 0, reverseCharge: false, notes: ["Test & <Hinweis>"], paymentTerms: "30 Tage",
};

describe("XRechnung", () => {
  it("rechnet Abschlagspositionen periodengerecht und stimmt mit Belegsummen überein", () => {
    const lines = periodLines([
      { ordinal: "01.01", shortText: "Mauerwerk", unit: "m²", unitPriceCents: 4550, cumulativeQuantity: "120", previousQuantity: "80", cumulativeNetCents: 546000 },
      { ordinal: "01.02", shortText: "Ohne Fortschritt", unit: "Stk", unitPriceCents: 1000, cumulativeQuantity: "5", previousQuantity: "5", cumulativeNetCents: 5000 },
    ]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ quantity: "40", netCents: 182000 });
    // 5 % Einbehalt kumulativ verrechnet → Netto 172.900 €, USt 19 %
    const xml = buildXRechnung({ ...base, lines, netCents: 172900, vatCents: 32851 });
    expect(xml).toContain("<ram:LineTotalAmount>1820.00</ram:LineTotalAmount>");
    expect(xml).toContain("<ram:AllowanceTotalAmount>91.00</ram:AllowanceTotalAmount>");
    expect(xml).toContain("<ram:TaxBasisTotalAmount>1729.00</ram:TaxBasisTotalAmount>");
    expect(xml).toContain('<ram:TaxTotalAmount currencyID="EUR">328.51</ram:TaxTotalAmount>');
    expect(xml).toContain("<ram:DuePayableAmount>2057.51</ram:DuePayableAmount>");
    expect(xml).toContain('<ram:BilledQuantity unitCode="MTK">40</ram:BilledQuantity>');
    expect(xml).toContain("Test &amp; &lt;Hinweis&gt;");
    expect(xml).toContain("urn:xeinkauf.de:kosit:xrechnung_3.0");
  });
  it("bildet § 13b als Kategorie AE ohne Steuer ab", () => {
    const xml = buildXRechnung({ ...base, reverseCharge: true, lines: [{ ordinal: "1", name: "x", unit: "psch", quantity: "1", unitPriceCents: 100000, netCents: 100000 }], netCents: 100000, vatCents: 0 });
    expect(xml).toContain("<ram:CategoryCode>AE</ram:CategoryCode>");
    expect(xml).toContain("VATEX-EU-AE");
    expect(xml).toContain("<ram:GrandTotalAmount>1000.00</ram:GrandTotalAmount>");
  });
  it("meldet fehlende Pflichtangaben", () => {
    const m = missingFields({ ...base, seller: { ...party, email: null, phone: null }, iban: null, reverseCharge: true, buyer: { ...party, vatId: null } });
    expect(m.join(" ")).toMatch(/E-Mail.*Telefon.*IBAN.*13b/s);
    expect(unitCode("Std")).toBe("HUR");
  });
});

describe("DATEV", () => {
  it("erzeugt Kopf, Spaltenzeile und Buchung im EXTF-Format", () => {
    const csv = buildBuchungsstapel({ consultantNo: 1234567, clientNo: 10001, fiscalYearStart: "2026-01-01", accountLength: 4, from: "2026-11-01", to: "2026-11-30", label: "ER 2026-11", chart: "SKR03", createdAt: new Date(2026, 11, 2, 10, 0, 0) },
      [{ amountCents: 205751, debitCredit: "H", account: "70001", contraAccount: "3100", buKey: "9", docDate: "2026-11-30", docNo: "RE-2026-00001", docNo2: "301226", text: "Müller Bau GmbH", kost1: "WOHNPARK", kost2: "330" }]);
    const [h, cols, row] = csv.split("\r\n");
    expect(h.startsWith('"EXTF";700;21;"Buchungsstapel";13;20261202100000000;')).toBe(true);
    expect(h).toContain(';1234567;10001;20260101;4;20261101;20261130;"ER 2026-11"');
    expect(h).toContain(';"03";');
    expect(cols.split(";")[0]).toBe('"Umsatz (ohne Soll/Haben-Kz)"');
    expect(row.startsWith('2057,51;"H";"EUR";;;"";70001;3100;"9";3011;"RE-2026-00001";"301226"')).toBe(true);
    expect(cols.split(";").length).toBe(row.split(";").length);
    expect(ttmm("2026-03-07")).toBe("0703");
    expect(belegfeld("RE 2026/001_ä")).toBe("RE2026/001");
  });
  it("kodiert Windows-1252", () => {
    expect([...toCp1252("Ä€ü")]).toEqual([0xc4, 0x80, 0xfc]);
  });
});

describe("SEPA", () => {
  it("prüft IBAN und erzeugt pain.001.001.09", () => {
    expect(ibanValid("DE89 3704 0044 0532 0130 00")).toBe(true);
    expect(ibanValid("DE89370400440532013001")).toBe(false);
    expect(sepaText("Müller & Söhne – Straße", 70)).toBe("Mueller + Soehne - Strasse");
    const xml = buildPain001({ msgId: "BP1", createdAt: new Date("2026-12-02T10:00:00Z"), initiator: "Bauträger AG", debtorName: "Bauträger AG", debtorIban: "DE89370400440532013000", debtorBic: null, executionDate: "2026-12-03",
      txs: [{ endToEndId: "RE-1", amountCents: 174888, creditorName: "Müller Bau", creditorIban: "DE02120300000000202051", creditorBic: null, remittance: "Rechnung RE-1" }, { endToEndId: "RE-2", amountCents: 12, creditorName: "X", creditorIban: "DE02120300000000202051", creditorBic: "BYLADEM1001", remittance: "R" }] });
    expect(xml).toContain('xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.09"');
    expect(xml).toContain("<NbOfTxs>2</NbOfTxs>");
    expect(xml).toContain("<CtrlSum>1749.00</CtrlSum>");
    expect(xml).toContain("<ReqdExctnDt><Dt>2026-12-03</Dt></ReqdExctnDt>");
    expect(xml).toContain("<Id>NOTPROVIDED</Id>");
    expect(xml).toContain("<BICFI>BYLADEM1001</BICFI>");
    expect(xml).toContain("<Nm>Mueller Bau</Nm>");
  });
});
