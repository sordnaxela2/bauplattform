export const PROJECT_KINDS: [string, string, string][] = [
  ["neubau", "Neubau", "Ein neues Gebäude errichten"], ["sanierung", "Sanierung", "Bestehendes instand setzen"], ["kernsanierung", "Kernsanierung", "Rückbau bis auf die Tragstruktur"],
  ["modernisierung", "Modernisierung", "Standard verbessern"], ["umbau", "Umbau", "Grundrisse oder Nutzung ändern"], ["erweiterung", "Erweiterung", "Anbau, Aufstockung"],
  ["instandhaltung", "Instandhaltung", "Laufende Erhaltung"], ["energetisch", "Energetische Sanierung", "Dämmung, Fenster, Heizung"],
  ["einzelgewerk", "Einzelnes Gewerk", "Eine abgegrenzte Leistung"], ["gesamtprojekt", "Komplettes Bauprojekt", "Mehrere Gewerke koordiniert"], ["sonstiges", "Sonstiges", ""],
];
export const PROPERTY_TYPES: [string, string][] = [
  ["einfamilienhaus", "Einfamilienhaus"], ["mehrfamilienhaus", "Mehrfamilienhaus"], ["eigentumswohnung", "Eigentumswohnung"], ["buerogebaeude", "Bürogebäude"],
  ["gewerbe", "Gewerbeimmobilie"], ["hotel", "Hotel"], ["logistik", "Logistikimmobilie"], ["industrie", "Industrieimmobilie"], ["einzelhandel", "Einzelhandelsimmobilie"],
  ["oeffentlich", "Öffentliches Gebäude"], ["sonstige", "Sonstige Immobilie"],
];
export const label = (list: [string, string, ...string[]][], key: string | null | undefined) => list.find((x) => x[0] === key)?.[1] ?? key ?? "–";
export const VISIBILITY: Record<string, [string, string]> = {
  public: ["Öffentliche Ausschreibung", "Auf dem Marktplatz für alle registrierten Handwerksbetriebe sichtbar."],
  private: ["Private Ausschreibung", "Nur über Direktlink und für eingeladene Unternehmen sichtbar."],
  invited: ["An ausgewählte Unternehmen", "Nur die Unternehmen, die Sie einladen, sehen die Ausschreibung."],
  network: ["Im eigenen Handwerkernetzwerk", "Unternehmen, mit denen Sie bereits gearbeitet haben."],
  mixed: ["Öffentlich und mit Einladungen", "Auf dem Marktplatz sichtbar und zusätzlich gezielt eingeladen."],
};
export const CONTRACT_TYPES: Record<string, string> = { unit_price: "Einheitspreisvertrag", lump_sum: "Pauschalpreisvertrag", hourly: "Stundenlohnarbeiten" };
export const INVOICE_TYPES: Record<string, string> = { advance: "Anzahlungsrechnung", progress: "Abschlagsrechnung", partial: "Teilrechnung", final: "Schlussrechnung", correction: "Rechnungskorrektur", cancellation: "Stornorechnung" };
export const ORG_KIND: Record<string, string> = { client: "Auftraggeber", contractor: "Handwerksbetrieb", both: "Auftraggeber & Auftragnehmer", bank: "Bank / Investor", platform: "Plattform" };

/** Steuerliche Nachweise von Nachunternehmern (Bauabzugsteuer, § 13b UStG, Sozialversicherung). */
export const CERT_48B = "Freistellungsbescheinigung § 48b EStG";
export const CERT_KINDS = [CERT_48B, "Nachweis USt 1 TG (§ 13b UStG)", "Unbedenklichkeitsbescheinigung Krankenkasse", "Unbedenklichkeitsbescheinigung Berufsgenossenschaft"] as const;
