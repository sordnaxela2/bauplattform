/**
 * SEPA-Überweisungsdatei pain.001.001.09 (ISO 20022, DK-Datenformate Anlage 3). Reine Funktionen.
 * Die Datei wird im Online-Banking hochgeladen und dort freigegeben – die Plattform führt keine Zahlung aus.
 */
import { D, type Cents } from "@/lib/money";

export type SepaTx = { endToEndId: string; amountCents: Cents; creditorName: string; creditorIban: string; creditorBic: string | null; remittance: string };
export type SepaBatch = { msgId: string; createdAt: Date; initiator: string; debtorName: string; debtorIban: string; debtorBic: string | null; executionDate: string; txs: SepaTx[] };

const MAP: Record<string, string> = { ä: "ae", ö: "oe", ü: "ue", Ä: "Ae", Ö: "Oe", Ü: "Ue", ß: "ss", "&": "+", é: "e", è: "e", á: "a", à: "a", "–": "-", "—": "-", "„": "", "“": "", "”": "", "’": "'", "‘": "'" };
/** Zeichensatz SEPA-Basic-Latin: a-z A-Z 0-9 / - ? : ( ) . , ' + Leerzeichen. */
export function sepaText(s: string, max: number): string {
  const t = [...s].map((c) => MAP[c] ?? c).join("").replace(/[^A-Za-z0-9/\-?:().,'+ ]/g, " ").replace(/\s+/g, " ").trim();
  return t.slice(0, max);
}
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const amt = (c: Cents) => D(c).div(100).toFixed(2);
const iban = (s: string) => s.replace(/\s+/g, "").toUpperCase();

/** IBAN-Prüfziffer (ISO 13616, Modulo 97). */
export function ibanValid(raw: string): boolean {
  const s = iban(raw);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  const r = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let m = 0;
  for (const ch of r) m = (m * 10 + Number(ch)) % 97;
  return m === 1;
}

export function buildPain001(b: SepaBatch): string {
  const total = b.txs.reduce((a, t) => a + t.amountCents, 0);
  const agent = (bic: string | null) => (bic ? `<FinInstnId><BICFI>${esc(bic.replace(/\s+/g, "").toUpperCase())}</BICFI></FinInstnId>` : `<FinInstnId><Othr><Id>NOTPROVIDED</Id></Othr></FinInstnId>`);
  const txs = b.txs.map((t) => `
      <CdtTrfTxInf>
        <PmtId><EndToEndId>${esc(sepaText(t.endToEndId, 35) || "NOTPROVIDED")}</EndToEndId></PmtId>
        <Amt><InstdAmt Ccy="EUR">${amt(t.amountCents)}</InstdAmt></Amt>
        ${t.creditorBic ? `<CdtrAgt>${agent(t.creditorBic)}</CdtrAgt>` : ""}
        <Cdtr><Nm>${esc(sepaText(t.creditorName, 70))}</Nm></Cdtr>
        <CdtrAcct><Id><IBAN>${iban(t.creditorIban)}</IBAN></Id></CdtrAcct>
        <RmtInf><Ustrd>${esc(sepaText(t.remittance, 140))}</Ustrd></RmtInf>
      </CdtTrfTxInf>`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.09" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <CstmrCdtTrfInitn>
    <GrpHdr>
      <MsgId>${esc(sepaText(b.msgId, 35))}</MsgId>
      <CreDtTm>${b.createdAt.toISOString().slice(0, 19)}</CreDtTm>
      <NbOfTxs>${b.txs.length}</NbOfTxs>
      <CtrlSum>${amt(total)}</CtrlSum>
      <InitgPty><Nm>${esc(sepaText(b.initiator, 70))}</Nm></InitgPty>
    </GrpHdr>
    <PmtInf>
      <PmtInfId>${esc(sepaText(`${b.msgId}-1`, 35))}</PmtInfId>
      <PmtMtd>TRF</PmtMtd>
      <BtchBookg>true</BtchBookg>
      <NbOfTxs>${b.txs.length}</NbOfTxs>
      <CtrlSum>${amt(total)}</CtrlSum>
      <PmtTpInf><SvcLvl><Cd>SEPA</Cd></SvcLvl></PmtTpInf>
      <ReqdExctnDt><Dt>${b.executionDate}</Dt></ReqdExctnDt>
      <Dbtr><Nm>${esc(sepaText(b.debtorName, 70))}</Nm></Dbtr>
      <DbtrAcct><Id><IBAN>${iban(b.debtorIban)}</IBAN></Id></DbtrAcct>
      <DbtrAgt>${agent(b.debtorBic)}</DbtrAgt>
      <ChrgBr>SLEV</ChrgBr>${txs}
    </PmtInf>
  </CstmrCdtTrfInitn>
</Document>
`;
}
