/**
 * MaBV § 3 Abs. 2 – Ratenplan des Bauträgers (reine Funktionen, keine DB).
 *
 * Bauabschnitte nach § 3 Abs. 2 Satz 2 MaBV: 30 % nach Beginn der Erdarbeiten, von der restlichen Vertragssumme
 * 40 % Rohbau inkl. Zimmerer, 8 % Dachflächen/Dachrinnen, je 3 % Rohinstallation Heizung, Sanitär, Elektro,
 * 10 % Fenster inkl. Verglasung, 6 % Innenputz, 3 % Estrich, 4 % Fliesen im Sanitärbereich,
 * 12 % Bezugsfertigkeit Zug um Zug gegen Besitzübergabe, 3 % Fassade, 5 % vollständige Fertigstellung.
 * Die Bauabschnitte dürfen zu höchstens sieben Teilbeträgen zusammengefasst werden (§ 3 Abs. 2 Satz 1 MaBV).
 * Hinweis: Höchstsätze; vertraglich können geringere Raten vereinbart werden. Keine Rechtsberatung.
 */
import { D, type Cents } from "@/lib/money";
import Decimal from "decimal.js";

export type MabvMilestoneDef = { code: string; label: string; shareBp: number; installmentNo: number };

/** Anteile am Kaufpreis in Basispunkten (Summe 10 000 = 100 %). Vorschlag für die Bündelung in 7 Raten. */
export const MABV_DEFAULT: MabvMilestoneDef[] = [
  { code: "erdarbeiten", label: "Beginn der Erdarbeiten", shareBp: 3000, installmentNo: 1 },
  { code: "rohbau", label: "Rohbaufertigstellung einschließlich Zimmererarbeiten", shareBp: 2800, installmentNo: 2 },
  { code: "dach", label: "Herstellung der Dachflächen und Dachrinnen", shareBp: 560, installmentNo: 3 },
  { code: "heizung", label: "Rohinstallation der Heizungsanlagen", shareBp: 210, installmentNo: 3 },
  { code: "sanitaer", label: "Rohinstallation der Sanitäranlagen", shareBp: 210, installmentNo: 3 },
  { code: "elektro", label: "Rohinstallation der Elektroanlagen", shareBp: 210, installmentNo: 3 },
  { code: "fenster", label: "Fenstereinbau einschließlich der Verglasung", shareBp: 700, installmentNo: 4 },
  { code: "innenputz", label: "Innenputz, ausgenommen Beiputzarbeiten", shareBp: 420, installmentNo: 4 },
  { code: "estrich", label: "Estrich", shareBp: 210, installmentNo: 4 },
  { code: "fliesen", label: "Fliesenarbeiten im Sanitärbereich", shareBp: 280, installmentNo: 5 },
  { code: "fassade", label: "Fassadenarbeiten", shareBp: 210, installmentNo: 5 },
  { code: "bezugsfertig", label: "Bezugsfertigkeit und Zug um Zug gegen Besitzübergabe", shareBp: 840, installmentNo: 6 },
  { code: "fertigstellung", label: "Vollständige Fertigstellung", shareBp: 350, installmentNo: 7 },
];

export const MAX_INSTALLMENTS = 7;
/** § 650m Abs. 2 BGB: Sicherheit von 5 % der Vergütung bei Verbraucherverträgen. */
export const CONSUMER_SECURITY_BP = 500;

export type Installment = { no: number; shareBp: number; cumulativeBp: number; milestones: { code: string; label: string; shareBp: number; reachedOn: string | null }[]; reached: boolean; reachedOn: string | null };

export function validatePlan(ms: { shareBp: number; installmentNo: number }[]): string[] {
  const errs: string[] = [];
  const total = ms.reduce((a, m) => a + m.shareBp, 0);
  if (total !== 10000) errs.push(`Die Anteile ergeben ${(total / 100).toLocaleString("de-DE")} % statt 100 %.`);
  const nos = new Set(ms.map((m) => m.installmentNo));
  if ([...nos].some((n) => n < 1 || n > MAX_INSTALLMENTS)) errs.push("Ratennummern müssen zwischen 1 und 7 liegen (§ 3 Abs. 2 MaBV).");
  return errs;
}

/** Bündelt die Bauabschnitte zu Raten. Eine Rate ist erreicht, wenn alle ihre Bauabschnitte erreicht sind. */
export function installments(ms: { code: string; label: string; shareBp: number; installmentNo: number; reachedOn: string | null; sortOrder?: number }[]): Installment[] {
  const byNo = new Map<number, Installment>();
  for (const m of [...ms].sort((a, b) => a.installmentNo - b.installmentNo || (a.sortOrder ?? 0) - (b.sortOrder ?? 0))) {
    const it = byNo.get(m.installmentNo) ?? { no: m.installmentNo, shareBp: 0, cumulativeBp: 0, milestones: [], reached: true, reachedOn: null };
    it.shareBp += m.shareBp;
    it.milestones.push({ code: m.code, label: m.label, shareBp: m.shareBp, reachedOn: m.reachedOn });
    if (!m.reachedOn) it.reached = false;
    else if (!it.reachedOn || m.reachedOn > it.reachedOn) it.reachedOn = m.reachedOn;
    byNo.set(m.installmentNo, it);
  }
  const list = [...byNo.values()].sort((a, b) => a.no - b.no);
  let cum = 0;
  for (const i of list) { cum += i.shareBp; i.cumulativeBp = cum; if (!i.reached) i.reachedOn = null; }
  return list;
}

const roundCents = (v: Decimal) => v.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();

/**
 * Betrag einer Rate. Über die kumulierten Anteile gerechnet, damit sich Rundungen nicht aufaddieren:
 * Rate n = rund(Preis × kumuliert_n) − rund(Preis × kumuliert_{n−1}). Summe aller Raten = Kaufpreis.
 */
export function installmentAmount(priceCents: Cents, cumulativeBp: number, shareBp: number): Cents {
  const to = roundCents(D(priceCents).mul(cumulativeBp).div(10000));
  const from = roundCents(D(priceCents).mul(cumulativeBp - shareBp).div(10000));
  return to - from;
}

/**
 * Anzufordernder Betrag mit § 650m BGB: Bei Verbrauchern und Variante „Einbehalt“ wird von der ersten Rate
 * 5 % der Gesamtvergütung einbehalten und mit der letzten Rate (vollständige Fertigstellung) fällig.
 */
export function requestAmount(opts: { priceCents: Cents; inst: Pick<Installment, "no" | "shareBp" | "cumulativeBp">; firstNo: number; lastNo: number; consumer: boolean; security: "withhold" | "guarantee" | "none" }) {
  const gross = installmentAmount(opts.priceCents, opts.inst.cumulativeBp, opts.inst.shareBp);
  const sec = opts.consumer && opts.security === "withhold" ? roundCents(D(opts.priceCents).mul(CONSUMER_SECURITY_BP).div(10000)) : 0;
  let withheld = 0;
  if (sec && opts.inst.no === opts.firstNo) withheld = Math.min(sec, gross);
  if (sec && opts.inst.no === opts.lastNo && opts.lastNo !== opts.firstNo) withheld = -sec; // Einbehalt wird fällig
  return { grossCents: gross, securityWithheldCents: withheld, amountCents: gross - withheld };
}

/** Voraussetzungen nach § 3 Abs. 1 MaBV (vereinfachte Prüfung, die Bestätigung trägt der Bauträger). */
export function prerequisiteGaps(p: { buildingPermitOn: string | null; encumbranceReleaseOn: string | null }, u: { contractSignedOn: string | null; priorityNoticeOn: string | null; purchasePriceCents: number | null }, asOf?: string) {
  const gaps: string[] = [];
  if (!u.contractSignedOn) gaps.push("Kaufvertrag (Beurkundung) nicht erfasst");
  if (!u.purchasePriceCents) gaps.push("Kaufpreis fehlt");
  if (!u.priorityNoticeOn) gaps.push("Auflassungsvormerkung nicht eingetragen");
  if (!p.encumbranceReleaseOn) gaps.push("Lastenfreistellung nicht gesichert");
  if (!p.buildingPermitOn) gaps.push("Baugenehmigung bzw. Bestätigung nach § 3 Abs. 1 Nr. 4 MaBV fehlt");
  else if (asOf) {
    // § 3 Abs. 1 Nr. 4 MaBV: frühestens einen Monat nach Zugang der Baugenehmigung/Bestätigung beim Käufer
    const d = new Date(`${p.buildingPermitOn}T12:00:00`); d.setMonth(d.getMonth() + 1);
    if (d.toISOString().slice(0, 10) > asOf) gaps.push(`Monatsfrist nach Baugenehmigung läuft bis ${d.toLocaleDateString("de-DE")}`);
  }
  return gaps;
}
