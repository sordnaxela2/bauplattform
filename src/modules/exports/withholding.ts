/**
 * Bauabzugsteuer (§§ 48 ff. EStG): Unternehmerische Auftraggeber müssen 15 % der Gegenleistung für
 * Bauleistungen einbehalten und ans Finanzamt abführen, wenn der Leistende keine gültige
 * Freistellungsbescheinigung (§ 48b EStG) vorlegt – außer unterhalb der Bagatellgrenzen (§ 48 Abs. 2 EStG).
 *
 * Diese Funktion gibt nur Hinweise; sie verändert keine Rechnungsbeträge. Nicht steuerlich geprüft.
 */
export const WITHHOLDING_BP = 1500;
export const BAGATELLE_CENTS = 5_000_00; // 5.000 € je Leistendem und Kalenderjahr
export const BAGATELLE_VERMIETUNG_CENTS = 15_000_00; // bei ausschließlich steuerfreien Vermietungsumsätzen

export type Certificate = { certificateNo: string; validFrom: string; validUntil: string };

export function validCertificate(certs: Certificate[], onDate: string): Certificate | null {
  return certs.find((c) => c.validFrom <= onDate && c.validUntil >= onDate) ?? null;
}

export function withholdingCheck(input: { certs: Certificate[]; onDate: string; recipientIsBusiness: boolean; yearToDateGrossCents: number }):
  { level: "ok" | "warning"; message: string } {
  if (!input.recipientIsBusiness) return { level: "ok", message: "Bauabzugsteuer: Auftraggeber ist kein Unternehmer, kein Steuerabzug." };
  const c = validCertificate(input.certs, input.onDate);
  if (c) return { level: "ok", message: `Freistellungsbescheinigung nach § 48b EStG liegt vor (Nr. ${c.certificateNo}, gültig bis ${c.validUntil.split("-").reverse().join(".")}).` };
  if (input.yearToDateGrossCents <= BAGATELLE_CENTS) return { level: "warning", message: "Keine gültige Freistellungsbescheinigung hinterlegt. Bagatellgrenze (5.000 € im Jahr) bisher nicht überschritten; bitte Bescheinigung anfordern." };
  return { level: "warning", message: "Keine gültige Freistellungsbescheinigung (§ 48b EStG) hinterlegt. Ohne Bescheinigung sind 15 % Bauabzugsteuer einzubehalten und an das Finanzamt des Leistenden abzuführen. Bitte vor der Zahlung klären." };
}
