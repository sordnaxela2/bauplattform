/**
 * Marke an einer Stelle: Name, Claim und Akzentfarben. Zum Umbenennen nur `ACTIVE` ändern.
 * Die Zeichen (Logos) liegen in `src/components/BrandMark.tsx`.
 * Hinweis: Marken- und Domainverfügbarkeit der Vorschläge ist nicht geprüft.
 */
export type BrandKey = "bauplattform" | "baukontor" | "fugenlos" | "gewerkt" | "quader" | "tekto" | "ortwerk" | "kalk";

export const BRANDS: Record<BrandKey, { name: string; claim: string; accent: string; accentInk: string; accentSoft: string; highlight: string }> = {
  bauplattform: { name: "Bauplattform", claim: "Bauen an einem Ort.", accent: "#1f5b45", accentInk: "#174636", accentSoft: "#e6eee8", highlight: "#d99a2b" },
  baukontor: { name: "Baukontor", claim: "Das Kontor für Ihre Baustelle.", accent: "#1f5b45", accentInk: "#174636", accentSoft: "#e6eee8", highlight: "#d99a2b" },
  fugenlos: { name: "Fugenlos", claim: "Vergabe und Abrechnung ohne Lücken.", accent: "#d4501c", accentInk: "#a83c12", accentSoft: "#fae9e0", highlight: "#17171a" },
  quader: { name: "Quader", claim: "Solide vergeben, sauber abgerechnet.", accent: "#b4532a", accentInk: "#8e3f1e", accentSoft: "#f6ebe3", highlight: "#2a2a28" },
  tekto: { name: "Tekto", claim: "Die Bauvergabe, die mitrechnet.", accent: "#0f6e66", accentInk: "#0b544e", accentSoft: "#e3f0ee", highlight: "#e8b23a" },
  ortwerk: { name: "Ortwerk", claim: "Alles vor Ort. Alles im Werk.", accent: "#4b5a26", accentInk: "#39451c", accentSoft: "#edefe2", highlight: "#d68a2e" },
  kalk: { name: "Kalk", claim: "Ausschreiben, kalkulieren, abrechnen.", accent: "#26262a", accentInk: "#000000", accentSoft: "#eef2dc", highlight: "#a9c934" },
  gewerkt: { name: "Gewerkt", claim: "Ausgeschrieben. Vergeben. Gewerkt.", accent: "#17171a", accentInk: "#000000", accentSoft: "#efede4", highlight: "#f2c200" },
};

/** Gewählt von Alex am 02.12.2026. */
export const ACTIVE: BrandKey = "fugenlos";
export const BRAND = { key: ACTIVE, ...BRANDS[ACTIVE] };
