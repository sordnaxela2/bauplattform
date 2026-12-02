/**
 * XRechnung 3.0 (EN 16931) in UN/CEFACT CII-Syntax – reiner Generator ohne DB.
 *
 * Abschlagsrechnungen werden periodengerecht abgebildet: Positionen enthalten die in diesem Zeitraum
 * abgerechnete Menge (kumuliert − bereits abgerechnet), die kumulative Verrechnung von Nachlass und
 * Sicherheitseinbehalt steht als Nachlass auf Belegebene (BG-20), die Herleitung als Bemerkung (BT-22).
 * So stimmen Steuerbemessung und Umsatzsteuer exakt mit der Plattformrechnung überein (BR-CO-10 … 16).
 */
import { D, lineTotal, type Cents } from "@/lib/money";

export const XR_GUIDELINE = "urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0";
export const XR_PROCESS = "urn:fdc:peppol.eu:2017:poacc:billing:01:1.0";

export type XrParty = {
  name: string; street: string | null; postalCode: string | null; city: string | null; country?: string;
  vatId: string | null; taxNumber: string | null; email: string | null; phone?: string | null; contactName?: string | null;
};
export type XrLine = { ordinal: string; name: string; unit: string; quantity: string; unitPriceCents: Cents; netCents: Cents };
export type XrInvoice = {
  number: string; typeCode: "326" | "380" | "384"; issueDate: string; dueDate: string | null;
  periodStart: string | null; periodEnd: string | null; buyerReference: string; contractNumber: string | null;
  projectId: string | null; projectName: string | null; precedingInvoice: { number: string; issueDate: string | null } | null;
  seller: XrParty; buyer: XrParty; iban: string | null; bic: string | null; accountName: string | null;
  lines: XrLine[]; netCents: Cents; vatBp: number; vatCents: Cents; reverseCharge: boolean;
  notes: string[]; paymentTerms: string;
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const amt = (c: Cents) => D(c).div(100).toFixed(2);
const d102 = (iso: string) => iso.replace(/-/g, "").slice(0, 8);
const dt = (tag: string, iso: string) => `<${tag}><udt:DateTimeString format="102">${d102(iso)}</udt:DateTimeString></${tag}>`;
const opt = (tag: string, v: string | null | undefined) => (v ? `<${tag}>${esc(v)}</${tag}>` : "");

/** UN/ECE Rec. 20 Einheitencodes für gängige Bau-Einheiten. */
export function unitCode(u: string): string {
  const k = u.trim().toLowerCase().replace(/\.$/, "");
  const map: Record<string, string> = {
    "m²": "MTK", m2: "MTK", qm: "MTK", "m³": "MTQ", m3: "MTQ", cbm: "MTQ", m: "MTR", lfm: "MTR", "lfd. m": "MTR", stk: "H87", st: "H87", stück: "H87",
    psch: "LS", pauschal: "LS", h: "HUR", std: "HUR", stunde: "HUR", kg: "KGM", t: "TNE", l: "LTR", wo: "WEE", woche: "WEE", tag: "DAY", tage: "DAY", mon: "MON", monat: "MON",
  };
  return map[k] ?? "C62";
}

/** Pflichtangaben nach § 14 UStG / XRechnung (BR-DE), die für einen gültigen Export fehlen. */
export function missingFields(x: Pick<XrInvoice, "seller" | "buyer" | "iban" | "reverseCharge" | "buyerReference">): string[] {
  const m: string[] = [];
  const s = x.seller, b = x.buyer;
  if (!s.street || !s.postalCode || !s.city) m.push("Anschrift des Rechnungsstellers (Straße, PLZ, Ort)");
  if (!s.vatId && !s.taxNumber) m.push("USt-IdNr. oder Steuernummer des Rechnungsstellers");
  if (!s.email) m.push("E-Mail-Adresse des Rechnungsstellers (elektronische Adresse BT-34, Kontakt BG-6)");
  if (!s.phone) m.push("Telefonnummer des Rechnungsstellers (Kontakt BG-6)");
  if (!x.iban) m.push("IBAN des Rechnungsstellers (Zahlungsanweisung BG-16)");
  if (!b.postalCode || !b.city) m.push("Anschrift des Rechnungsempfängers (PLZ, Ort)");
  if (!b.email) m.push("E-Mail-Adresse des Rechnungsempfängers (elektronische Adresse BT-49)");
  if (!x.buyerReference) m.push("Käuferreferenz (BT-10, z. B. Leitweg-ID oder Bestellnummer)");
  if (x.reverseCharge && !b.vatId) m.push("USt-IdNr. des Leistungsempfängers (bei § 13b UStG, BR-AE-02)");
  return m;
}

function party(tag: string, p: XrParty, withContact: boolean) {
  const reg = [p.vatId ? `<ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">${esc(p.vatId)}</ram:ID></ram:SpecifiedTaxRegistration>` : "",
    p.taxNumber ? `<ram:SpecifiedTaxRegistration><ram:ID schemeID="FC">${esc(p.taxNumber)}</ram:ID></ram:SpecifiedTaxRegistration>` : ""].join("");
  const contact = withContact ? `<ram:DefinedTradeContact>${opt("ram:PersonName", p.contactName ?? p.name)}${p.phone ? `<ram:TelephoneUniversalCommunication><ram:CompleteNumber>${esc(p.phone)}</ram:CompleteNumber></ram:TelephoneUniversalCommunication>` : ""}${p.email ? `<ram:EmailURIUniversalCommunication><ram:URIID>${esc(p.email)}</ram:URIID></ram:EmailURIUniversalCommunication>` : ""}</ram:DefinedTradeContact>` : "";
  return `<ram:${tag}><ram:Name>${esc(p.name)}</ram:Name>${contact}<ram:PostalTradeAddress>${opt("ram:PostcodeCode", p.postalCode)}${opt("ram:LineOne", p.street)}${opt("ram:CityName", p.city)}<ram:CountryID>${p.country ?? "DE"}</ram:CountryID></ram:PostalTradeAddress>${p.email ? `<ram:URIUniversalCommunication><ram:URIID schemeID="EM">${esc(p.email)}</ram:URIID></ram:URIUniversalCommunication>` : ""}${reg}</ram:${tag}>`;
}

export function buildXRechnung(x: XrInvoice): string {
  const cat = x.reverseCharge ? "AE" : x.vatBp === 0 ? "Z" : "S";
  const rate = x.reverseCharge ? "0" : D(x.vatBp).div(100).toFixed(2);
  const vatCents = x.reverseCharge ? 0 : x.vatCents;
  const taxCore = (extra = "") => `<ram:TypeCode>VAT</ram:TypeCode>${x.reverseCharge ? "<ram:ExemptionReason>Steuerschuldnerschaft des Leistungsempfängers</ram:ExemptionReason>" : ""}${extra}<ram:CategoryCode>${cat}</ram:CategoryCode>${x.reverseCharge ? "<ram:ExemptionReasonCode>VATEX-EU-AE</ram:ExemptionReasonCode>" : ""}<ram:RateApplicablePercent>${rate}</ram:RateApplicablePercent>`;
  const lineTax = `<ram:TypeCode>VAT</ram:TypeCode><ram:CategoryCode>${cat}</ram:CategoryCode><ram:RateApplicablePercent>${rate}</ram:RateApplicablePercent>`;
  const sumLines = x.lines.reduce((a, l) => a + l.netCents, 0);
  const diff = sumLines - x.netCents; // > 0: Nachlass/Einbehalt (Allowance), < 0: Zuschlag (Charge)
  const allowance = diff > 0 ? diff : 0, charge = diff < 0 ? -diff : 0;

  const lines = x.lines.map((l, i) => `
    <ram:IncludedSupplyChainTradeLineItem>
      <ram:AssociatedDocumentLineDocument><ram:LineID>${i + 1}</ram:LineID></ram:AssociatedDocumentLineDocument>
      <ram:SpecifiedTradeProduct><ram:SellerAssignedID>${esc(l.ordinal)}</ram:SellerAssignedID><ram:Name>${esc(l.name || l.ordinal)}</ram:Name></ram:SpecifiedTradeProduct>
      <ram:SpecifiedLineTradeAgreement><ram:NetPriceProductTradePrice><ram:ChargeAmount>${amt(l.unitPriceCents)}</ram:ChargeAmount></ram:NetPriceProductTradePrice></ram:SpecifiedLineTradeAgreement>
      <ram:SpecifiedLineTradeDelivery><ram:BilledQuantity unitCode="${unitCode(l.unit)}">${D(l.quantity).toFixed()}</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery>
      <ram:SpecifiedLineTradeSettlement><ram:ApplicableTradeTax>${lineTax}</ram:ApplicableTradeTax><ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>${amt(l.netCents)}</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation></ram:SpecifiedLineTradeSettlement>
    </ram:IncludedSupplyChainTradeLineItem>`).join("");

  const ac = (isCharge: boolean, c: Cents, reason: string) => `<ram:SpecifiedTradeAllowanceCharge><ram:ChargeIndicator><udt:Indicator>${isCharge}</udt:Indicator></ram:ChargeIndicator><ram:ActualAmount>${amt(c)}</ram:ActualAmount><ram:Reason>${esc(reason)}</ram:Reason><ram:CategoryTradeTax>${lineTax}</ram:CategoryTradeTax></ram:SpecifiedTradeAllowanceCharge>`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100" xmlns:qdt="urn:un:unece:uncefact:data:standard:QualifiedDataType:100" xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">
  <rsm:ExchangedDocumentContext>
    <ram:BusinessProcessSpecifiedDocumentContextParameter><ram:ID>${XR_PROCESS}</ram:ID></ram:BusinessProcessSpecifiedDocumentContextParameter>
    <ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>${XR_GUIDELINE}</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter>
  </rsm:ExchangedDocumentContext>
  <rsm:ExchangedDocument>
    <ram:ID>${esc(x.number)}</ram:ID>
    <ram:TypeCode>${x.typeCode}</ram:TypeCode>
    ${dt("ram:IssueDateTime", x.issueDate)}
    ${x.notes.map((n) => `<ram:IncludedNote><ram:Content>${esc(n)}</ram:Content></ram:IncludedNote>`).join("\n    ")}
  </rsm:ExchangedDocument>
  <rsm:SupplyChainTradeTransaction>${lines}
    <ram:ApplicableHeaderTradeAgreement>
      <ram:BuyerReference>${esc(x.buyerReference)}</ram:BuyerReference>
      ${party("SellerTradeParty", x.seller, true)}
      ${party("BuyerTradeParty", x.buyer, false)}
      ${x.contractNumber ? `<ram:ContractReferencedDocument><ram:IssuerAssignedID>${esc(x.contractNumber)}</ram:IssuerAssignedID></ram:ContractReferencedDocument>` : ""}
      ${x.projectId ? `<ram:SpecifiedProcuringProject><ram:ID>${esc(x.projectId)}</ram:ID><ram:Name>${esc(x.projectName ?? x.projectId)}</ram:Name></ram:SpecifiedProcuringProject>` : ""}
    </ram:ApplicableHeaderTradeAgreement>
    <ram:ApplicableHeaderTradeDelivery>${x.periodEnd ? `<ram:ActualDeliverySupplyChainEvent>${dt("ram:OccurrenceDateTime", x.periodEnd)}</ram:ActualDeliverySupplyChainEvent>` : ""}</ram:ApplicableHeaderTradeDelivery>
    <ram:ApplicableHeaderTradeSettlement>
      <ram:PaymentReference>${esc(x.number)}</ram:PaymentReference>
      <ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>
      ${x.iban ? `<ram:SpecifiedTradeSettlementPaymentMeans><ram:TypeCode>58</ram:TypeCode><ram:PayeePartyCreditorFinancialAccount><ram:IBANID>${esc(x.iban.replace(/\s+/g, ""))}</ram:IBANID>${opt("ram:AccountName", x.accountName)}</ram:PayeePartyCreditorFinancialAccount>${x.bic ? `<ram:PayeeSpecifiedCreditorFinancialInstitution><ram:BICID>${esc(x.bic)}</ram:BICID></ram:PayeeSpecifiedCreditorFinancialInstitution>` : ""}</ram:SpecifiedTradeSettlementPaymentMeans>` : ""}
      <ram:ApplicableTradeTax><ram:CalculatedAmount>${amt(vatCents)}</ram:CalculatedAmount>${taxCore(`<ram:BasisAmount>${amt(x.netCents)}</ram:BasisAmount>`)}</ram:ApplicableTradeTax>
      ${x.periodStart && x.periodEnd ? `<ram:BillingSpecifiedPeriod>${dt("ram:StartDateTime", x.periodStart)}${dt("ram:EndDateTime", x.periodEnd)}</ram:BillingSpecifiedPeriod>` : ""}
      ${allowance ? ac(false, allowance, "Nachlass und Sicherheitseinbehalt lt. Vertrag (kumulativ verrechnet)") : ""}${charge ? ac(true, charge, "Ausgleich kumulative Verrechnung") : ""}
      <ram:SpecifiedTradePaymentTerms><ram:Description>${esc(x.paymentTerms)}</ram:Description>${x.dueDate ? dt("ram:DueDateDateTime", x.dueDate) : ""}</ram:SpecifiedTradePaymentTerms>
      <ram:SpecifiedTradeSettlementHeaderMonetarySummation>
        <ram:LineTotalAmount>${amt(sumLines)}</ram:LineTotalAmount>
        <ram:ChargeTotalAmount>${amt(charge)}</ram:ChargeTotalAmount>
        <ram:AllowanceTotalAmount>${amt(allowance)}</ram:AllowanceTotalAmount>
        <ram:TaxBasisTotalAmount>${amt(x.netCents)}</ram:TaxBasisTotalAmount>
        <ram:TaxTotalAmount currencyID="EUR">${amt(vatCents)}</ram:TaxTotalAmount>
        <ram:GrandTotalAmount>${amt(x.netCents + vatCents)}</ram:GrandTotalAmount>
        <ram:TotalPrepaidAmount>0.00</ram:TotalPrepaidAmount>
        <ram:DuePayableAmount>${amt(x.netCents + vatCents)}</ram:DuePayableAmount>
      </ram:SpecifiedTradeSettlementHeaderMonetarySummation>
      ${x.precedingInvoice ? `<ram:InvoiceReferencedDocument><ram:IssuerAssignedID>${esc(x.precedingInvoice.number)}</ram:IssuerAssignedID>${x.precedingInvoice.issueDate ? `<ram:FormattedIssueDateTime><qdt:DateTimeString format="102">${d102(x.precedingInvoice.issueDate)}</qdt:DateTimeString></ram:FormattedIssueDateTime>` : ""}</ram:InvoiceReferencedDocument>` : ""}
    </ram:ApplicableHeaderTradeSettlement>
  </rsm:SupplyChainTradeTransaction>
</rsm:CrossIndustryInvoice>
`;
}

/** Positionszeilen einer kumulativen Abschlagsrechnung auf den Abrechnungszeitraum umrechnen. */
export function periodLines(items: { ordinal: string; shortText: string; unit: string; unitPriceCents: Cents; cumulativeQuantity: string; previousQuantity: string; cumulativeNetCents: Cents }[]): XrLine[] {
  return items
    .map((i) => ({ ordinal: i.ordinal, name: i.shortText, unit: i.unit, quantity: D(i.cumulativeQuantity).sub(i.previousQuantity).toString(), unitPriceCents: i.unitPriceCents, netCents: i.cumulativeNetCents - lineTotal(i.previousQuantity, i.unitPriceCents) }))
    .filter((l) => !D(l.quantity).isZero() || l.netCents !== 0);
}
