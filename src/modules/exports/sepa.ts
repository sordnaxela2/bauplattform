/**
 * SEPA-Überweisungsdatei (pain.001.001.09, ISO 20022) zum Hochladen ins eigene Online-Banking.
 * Die Plattform führt keine Zahlung aus: Die Datei muss im Banking geprüft und dort autorisiert werden.
 */
import { amount, escapeXml } from "./xrechnung";

/** Prüfziffer nach ISO 13616 (mod 97). */
export function isValidIban(iban: string | null | undefined): boolean {
  if (!iban) return false;
  const s = iban.replace(/\s/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  if (s.startsWith("DE") && s.length !== 22) return false;
  const r = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let m = 0;
  for (const d of r) m = (m * 10 + Number(d)) % 97;
  return m === 1;
}

/** SEPA-Zeichensatz (Latin, eingeschränkt): Umlaute umschreiben, Unbekanntes entfernen. */
export function sepaText(s: string, max: number): string {
  const map: Record<string, string> = { ä: "ae", ö: "oe", ü: "ue", Ä: "Ae", Ö: "Oe", Ü: "Ue", ß: "ss", "&": "+", "–": "-", "„": "", "“": "" };
  return s.replace(/[äöüÄÖÜß&–„“]/g, (c) => map[c]).replace(/[^A-Za-z0-9/\-?:().,'+ ]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
}

export type SepaTransfer = { endToEndId: string; amountCents: number; creditorName: string; creditorIban: string; creditorBic?: string | null; remittance: string };
export type SepaBatch = {
  messageId: string; createdAt: Date; executionDate: string;
  debtorName: string; debtorIban: string; debtorBic?: string | null;
  transfers: SepaTransfer[];
};

export function buildSepaPain001(b: SepaBatch): string {
  if (!b.transfers.length) throw new Error("Keine Zahlungen ausgewählt.");
  if (!isValidIban(b.debtorIban)) throw new Error("Die IBAN Ihres Unternehmens ist ungültig oder fehlt (Unternehmensprofil).");
  for (const t of b.transfers) {
    if (!isValidIban(t.creditorIban)) throw new Error(`Ungültige IBAN beim Empfänger ${t.creditorName}.`);
    if (!Number.isSafeInteger(t.amountCents) || t.amountCents <= 0) throw new Error(`Ungültiger Betrag für ${t.creditorName}.`);
  }
  const total = b.transfers.reduce((a, t) => a + t.amountCents, 0);
  const iban = (s: string) => s.replace(/\s/g, "").toUpperCase();
  const agent = (bic?: string | null) => bic ? `<FinInstnId><BICFI>${escapeXml(bic.replace(/\s/g, ""))}</BICFI></FinInstnId>` : `<FinInstnId><Othr><Id>NOTPROVIDED</Id></Othr></FinInstnId>`;
  const id = sepaText(b.messageId, 35);
  const tx = b.transfers.map((t) =>
    `<CdtTrfTxInf><PmtId><EndToEndId>${escapeXml(sepaText(t.endToEndId, 35))}</EndToEndId></PmtId><Amt><InstdAmt Ccy="EUR">${amount(t.amountCents)}</InstdAmt></Amt>${t.creditorBic ? `<CdtrAgt>${agent(t.creditorBic)}</CdtrAgt>` : ""}<Cdtr><Nm>${escapeXml(sepaText(t.creditorName, 70))}</Nm></Cdtr><CdtrAcct><Id><IBAN>${iban(t.creditorIban)}</IBAN></Id></CdtrAcct><RmtInf><Ustrd>${escapeXml(sepaText(t.remittance, 140))}</Ustrd></RmtInf></CdtTrfTxInf>`,
  ).join("");
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.09" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">`,
    `<CstmrCdtTrfInitn><GrpHdr><MsgId>${escapeXml(id)}</MsgId><CreDtTm>${b.createdAt.toISOString().slice(0, 19)}</CreDtTm><NbOfTxs>${b.transfers.length}</NbOfTxs><CtrlSum>${amount(total)}</CtrlSum><InitgPty><Nm>${escapeXml(sepaText(b.debtorName, 70))}</Nm></InitgPty></GrpHdr>`,
    `<PmtInf><PmtInfId>${escapeXml(id)}</PmtInfId><PmtMtd>TRF</PmtMtd><BtchBookg>false</BtchBookg><NbOfTxs>${b.transfers.length}</NbOfTxs><CtrlSum>${amount(total)}</CtrlSum><PmtTpInf><SvcLvl><Cd>SEPA</Cd></SvcLvl></PmtTpInf><ReqdExctnDt><Dt>${b.executionDate}</Dt></ReqdExctnDt><Dbtr><Nm>${escapeXml(sepaText(b.debtorName, 70))}</Nm></Dbtr><DbtrAcct><Id><IBAN>${iban(b.debtorIban)}</IBAN></Id></DbtrAcct><DbtrAgt>${agent(b.debtorBic)}</DbtrAgt><ChrgBr>SLEV</ChrgBr>${tx}</PmtInf>`,
    `</CstmrCdtTrfInitn></Document>`,
  ].join("\n");
}
