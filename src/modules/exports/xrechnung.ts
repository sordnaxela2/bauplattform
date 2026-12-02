/**
 * XRechnung (UBL 2.1, CIUS XRechnung 3.0) aus einer festgeschriebenen Rechnung.
 *
 * Reine Funktion ohne Datenbankzugriff: Eingabe sind bereits geladene, deterministisch berechnete Werte.
 * Es wird nichts neu berechnet, nur abgebildet und gegengeprüft. Weichen die Summen ab, wird
 * abgebrochen statt eine fehlerhafte E-Rechnung zu erzeugen.
 *
 * Abbildung der kumulativen Abschlagsrechnung (deutsche Baupraxis):
 *  - Positionen: kumulierte Menge × Vertrags-EP = kumulierter Positionswert
 *  - Nachlässe auf Belegebene: vertraglicher Nachlass, Sicherheitseinbehalt, bereits abgerechnete Abschläge
 *  - Steuerbasis = Nettobetrag dieser Rechnung (wie in der Rechnung selbst)
 *
 * Hinweis: Validiert gegen den KoSIT-Validator (Konfiguration XRechnung 3.0.2). Steuerliche Würdigung
 * (insb. Sicherheitseinbehalt vor/nach USt, § 13b UStG) ist nicht fachlich geprüft, siehe docs/DEVELOPER_REQUIREMENTS.md.
 */

export const XRECHNUNG_CUSTOMIZATION_ID = "urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0";
export const PEPPOL_PROFILE_ID = "urn:fdc:peppol.eu:2017:poacc:billing:01:1.0";

export type EParty = {
  name: string; street: string | null; postalCode: string | null; city: string | null; countryCode?: string;
  vatId: string | null; taxNumber?: string | null;
  /** Elektronische Adresse (BT-34/BT-49), hier E-Mail. */
  endpointEmail: string;
  contact?: { name: string; phone: string; email: string };
};

export type ELine = { id: string; name: string; quantity: string; unit: string; unitPriceCents: number; netCents: number };

export type EInvoiceInput = {
  number: string;
  issueDate: string; // YYYY-MM-DD
  dueDate: string | null;
  /** UNTDID 1001: 875 Abschlagsrechnung (Bau), 877 Schlussrechnung (Bau), 380 Rechnung, 384 Korrektur/Storno. */
  typeCode: "380" | "384" | "875" | "876" | "877";
  buyerReference: string;
  contractReference?: string | null;
  projectReference?: string | null;
  precedingInvoice?: { number: string; issueDate: string | null } | null;
  servicePeriod: { start: string; end: string } | null;
  seller: EParty;
  buyer: EParty;
  payment: { iban: string; bic?: string | null; accountName?: string | null; reference: string };
  paymentTermsNote: string;
  notes: string[];
  lines: ELine[];
  /** Nachlässe auf Belegebene (positiv = Abzug). */
  allowances: { reason: string; cents: number }[];
  vatRateBp: number;
  reverseCharge13b: boolean;
  /** Erwartete Werte aus der festgeschriebenen Rechnung, zur Gegenprüfung. */
  expected: { netCents: number; vatCents: number; grossCents: number };
};

const UNIT_CODES: Record<string, string> = {
  m2: "MTK", "m²": "MTK", qm: "MTK", m3: "MTQ", "m³": "MTQ", m: "MTR", lfm: "MTR", lm: "MTR", km: "KMT",
  stk: "H87", "st": "H87", "stück": "H87", psch: "LS", pauschal: "LS", h: "HUR", std: "HUR", stunde: "HUR", stunden: "HUR",
  kg: "KGM", t: "TNE", l: "LTR", tag: "DAY", tage: "DAY", d: "DAY", wo: "WEE", monat: "MON", mt: "MON",
};
export function unitCode(unit: string): string {
  return UNIT_CODES[unit.trim().toLowerCase().replace(/\.$/, "")] ?? "C62";
}

export const escapeXml = (s: string) =>
  s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

/** Cent → "1234.56" (Punkt, zwei Nachkommastellen, ohne Gleitkomma). */
export function amount(cents: number): string {
  if (!Number.isSafeInteger(cents)) throw new Error(`Ungültiger Cent-Betrag: ${cents}`);
  const neg = cents < 0;
  const a = Math.abs(cents);
  return `${neg ? "-" : ""}${Math.floor(a / 100)}.${String(a % 100).padStart(2, "0")}`;
}
const pct = (bp: number) => (bp / 100).toFixed(2);
const qtyStr = (q: string) => q.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");

function el(name: string, value: string | null | undefined, attrs = ""): string {
  if (value == null || value === "") return "";
  return `<${name}${attrs}>${escapeXml(value)}</${name}>`;
}

export class EInvoiceError extends Error {}

function party(p: EParty, role: "seller" | "buyer"): string {
  const address = `<cac:PostalAddress>${el("cbc:StreetName", p.street)}${el("cbc:CityName", p.city)}${el("cbc:PostalZone", p.postalCode)}<cac:Country>${el("cbc:IdentificationCode", p.countryCode ?? "DE")}</cac:Country></cac:PostalAddress>`;
  const taxSchemes = [
    p.vatId ? `<cac:PartyTaxScheme>${el("cbc:CompanyID", p.vatId.replace(/\s/g, ""))}<cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>` : "",
    role === "seller" && p.taxNumber ? `<cac:PartyTaxScheme>${el("cbc:CompanyID", p.taxNumber)}<cac:TaxScheme><cbc:ID>FC</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>` : "",
  ].join("");
  const contact = p.contact ? `<cac:Contact>${el("cbc:Name", p.contact.name)}${el("cbc:Telephone", p.contact.phone)}${el("cbc:ElectronicMail", p.contact.email)}</cac:Contact>` : "";
  return `<cac:Party>${el("cbc:EndpointID", p.endpointEmail, ' schemeID="EM"')}<cac:PartyName>${el("cbc:Name", p.name)}</cac:PartyName>${address}${taxSchemes}<cac:PartyLegalEntity>${el("cbc:RegistrationName", p.name)}</cac:PartyLegalEntity>${contact}</cac:Party>`;
}

/** Pflichtangaben prüfen, bevor XML erzeugt wird. Liefert verständliche Meldungen statt Validator-Codes. */
export function checkEInvoiceInput(i: EInvoiceInput): string[] {
  const e: string[] = [];
  const s = i.seller, b = i.buyer;
  if (!s.street || !s.city || !s.postalCode) e.push("Anschrift des Rechnungsstellers unvollständig (Straße, PLZ, Ort).");
  if (!b.city || !b.postalCode) e.push("Anschrift des Rechnungsempfängers unvollständig (PLZ, Ort).");
  if (!s.vatId && !s.taxNumber) e.push("Steuernummer oder USt-IdNr. des Rechnungsstellers fehlt.");
  if (!s.contact?.phone) e.push("Telefonnummer des Rechnungskontakts fehlt (Pflicht in XRechnung, BT-42). Bitte unter Buchhaltung & Exporte hinterlegen.");
  if (!s.endpointEmail) e.push("E-Mail-Adresse des Rechnungsstellers fehlt.");
  if (!b.endpointEmail) e.push("E-Mail-Adresse des Rechnungsempfängers fehlt.");
  if (!i.payment.iban) e.push("IBAN des Rechnungsstellers fehlt.");
  if (!i.servicePeriod) e.push("Leistungszeitraum fehlt.");
  if (!i.buyerReference) e.push("Käuferreferenz/Leitweg-ID fehlt.");
  if (i.reverseCharge13b) {
    if (!s.vatId) e.push("§ 13b UStG: USt-IdNr. des Rechnungsstellers erforderlich (BR-AE-02).");
    if (!b.vatId) e.push("§ 13b UStG: USt-IdNr. des Leistungsempfängers erforderlich (BR-AE-02).");
  }
  if (!i.lines.length) e.push("Die Rechnung enthält keine Positionen.");
  return e;
}

export function buildXRechnungUbl(i: EInvoiceInput): string {
  const problems = checkEInvoiceInput(i);
  if (problems.length) throw new EInvoiceError(problems.join(" "));

  const cat = i.reverseCharge13b ? "AE" : "S";
  const rateBp = i.reverseCharge13b ? 0 : i.vatRateBp;
  const taxCategory = (withReason: boolean) =>
    `<cac:TaxCategory><cbc:ID>${cat}</cbc:ID><cbc:Percent>${pct(rateBp)}</cbc:Percent>${withReason && i.reverseCharge13b ? "<cbc:TaxExemptionReasonCode>VATEX-EU-AE</cbc:TaxExemptionReasonCode><cbc:TaxExemptionReason>Steuerschuldnerschaft des Leistungsempfängers (§ 13b UStG)</cbc:TaxExemptionReason>" : ""}<cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:TaxCategory>`;

  const lineSum = i.lines.reduce((a, l) => a + l.netCents, 0);
  const allowances = i.allowances.filter((a) => a.cents !== 0);
  const allowanceSum = allowances.reduce((a, x) => a + x.cents, 0);
  const taxExclusive = lineSum - allowanceSum;
  if (taxExclusive !== i.expected.netCents) throw new EInvoiceError(`Summenabgleich fehlgeschlagen: Netto ${amount(taxExclusive)} ≠ Rechnung ${amount(i.expected.netCents)}.`);
  const vat = i.reverseCharge13b ? 0 : i.expected.vatCents;
  if (taxExclusive + vat !== i.expected.grossCents) throw new EInvoiceError("Summenabgleich fehlgeschlagen: Brutto weicht ab.");

  const lines = i.lines.map((l) => {
    if (l.unitPriceCents < 0) throw new EInvoiceError(`Negativer Einheitspreis bei Position ${l.id}.`);
    return `<cac:InvoiceLine>${el("cbc:ID", l.id)}<cbc:InvoicedQuantity unitCode="${unitCode(l.unit)}">${qtyStr(l.quantity)}</cbc:InvoicedQuantity><cbc:LineExtensionAmount currencyID="EUR">${amount(l.netCents)}</cbc:LineExtensionAmount><cac:Item>${el("cbc:Name", l.name.slice(0, 200) || l.id)}<cac:SellersItemIdentification>${el("cbc:ID", l.id)}</cac:SellersItemIdentification><cac:ClassifiedTaxCategory><cbc:ID>${cat}</cbc:ID><cbc:Percent>${pct(rateBp)}</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:ClassifiedTaxCategory></cac:Item><cac:Price><cbc:PriceAmount currencyID="EUR">${amount(l.unitPriceCents)}</cbc:PriceAmount></cac:Price></cac:InvoiceLine>`;
  }).join("");

  const allowanceXml = allowances.map((a) =>
    `<cac:AllowanceCharge><cbc:ChargeIndicator>false</cbc:ChargeIndicator><cbc:AllowanceChargeReason>${escapeXml(a.reason)}</cbc:AllowanceChargeReason><cbc:Amount currencyID="EUR">${amount(a.cents)}</cbc:Amount>${taxCategory(false)}</cac:AllowanceCharge>`,
  ).join("");

  const xml = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<ubl:Invoice xmlns:ubl="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">`,
    `<cbc:CustomizationID>${XRECHNUNG_CUSTOMIZATION_ID}</cbc:CustomizationID>`,
    `<cbc:ProfileID>${PEPPOL_PROFILE_ID}</cbc:ProfileID>`,
    el("cbc:ID", i.number),
    el("cbc:IssueDate", i.issueDate),
    el("cbc:DueDate", i.dueDate),
    `<cbc:InvoiceTypeCode>${i.typeCode}</cbc:InvoiceTypeCode>`,
    ...i.notes.map((n) => el("cbc:Note", n)),
    `<cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode>`,
    el("cbc:BuyerReference", i.buyerReference),
    i.servicePeriod ? `<cac:InvoicePeriod>${el("cbc:StartDate", i.servicePeriod.start)}${el("cbc:EndDate", i.servicePeriod.end)}</cac:InvoicePeriod>` : "",
    i.precedingInvoice ? `<cac:BillingReference><cac:InvoiceDocumentReference>${el("cbc:ID", i.precedingInvoice.number)}${el("cbc:IssueDate", i.precedingInvoice.issueDate)}</cac:InvoiceDocumentReference></cac:BillingReference>` : "",
    i.contractReference ? `<cac:ContractDocumentReference>${el("cbc:ID", i.contractReference)}</cac:ContractDocumentReference>` : "",
    i.projectReference ? `<cac:ProjectReference>${el("cbc:ID", i.projectReference)}</cac:ProjectReference>` : "",
    `<cac:AccountingSupplierParty>${party(i.seller, "seller")}</cac:AccountingSupplierParty>`,
    `<cac:AccountingCustomerParty>${party(i.buyer, "buyer")}</cac:AccountingCustomerParty>`,
    `<cac:PaymentMeans><cbc:PaymentMeansCode>58</cbc:PaymentMeansCode>${el("cbc:PaymentID", i.payment.reference)}<cac:PayeeFinancialAccount>${el("cbc:ID", i.payment.iban.replace(/\s/g, ""))}${el("cbc:Name", i.payment.accountName)}${i.payment.bic ? `<cac:FinancialInstitutionBranch>${el("cbc:ID", i.payment.bic)}</cac:FinancialInstitutionBranch>` : ""}</cac:PayeeFinancialAccount></cac:PaymentMeans>`,
    `<cac:PaymentTerms>${el("cbc:Note", i.paymentTermsNote)}</cac:PaymentTerms>`,
    allowanceXml,
    `<cac:TaxTotal><cbc:TaxAmount currencyID="EUR">${amount(vat)}</cbc:TaxAmount><cac:TaxSubtotal><cbc:TaxableAmount currencyID="EUR">${amount(taxExclusive)}</cbc:TaxableAmount><cbc:TaxAmount currencyID="EUR">${amount(vat)}</cbc:TaxAmount>${taxCategory(true)}</cac:TaxSubtotal></cac:TaxTotal>`,
    `<cac:LegalMonetaryTotal><cbc:LineExtensionAmount currencyID="EUR">${amount(lineSum)}</cbc:LineExtensionAmount><cbc:TaxExclusiveAmount currencyID="EUR">${amount(taxExclusive)}</cbc:TaxExclusiveAmount><cbc:TaxInclusiveAmount currencyID="EUR">${amount(taxExclusive + vat)}</cbc:TaxInclusiveAmount>${allowances.length ? `<cbc:AllowanceTotalAmount currencyID="EUR">${amount(allowanceSum)}</cbc:AllowanceTotalAmount>` : ""}<cbc:PayableAmount currencyID="EUR">${amount(taxExclusive + vat)}</cbc:PayableAmount></cac:LegalMonetaryTotal>`,
    lines,
    `</ubl:Invoice>`,
  ];
  return xml.filter(Boolean).join("\n");
}
