/**
 * Marke an einer Stelle: Name, Claim und Akzentfarben. Zum Umbenennen nur `ACTIVE` ändern.
 * Die Zeichen (Logos) liegen in `src/components/BrandMark.tsx`.
 * Hinweis: Marken- und Domainverfügbarkeit der Vorschläge ist nicht geprüft.
 */
export type BrandKey = "bauplattform" | "bautakt" | "richtwerk" | "lotrecht" | "gewerkhaus";

export const BRANDS: Record<BrandKey, { name: string; claim: string; accent: string; accentInk: string; accentSoft: string; highlight: string }> = {
  bauplattform: { name: "Bauplattform", claim: "Bauen an einem Ort.", accent: "#2453e0", accentInk: "#1b40b3", accentSoft: "#eef2fd", highlight: "#f5b301" },
  bautakt: { name: "Bautakt", claim: "Bauen im Takt.", accent: "#2453e0", accentInk: "#1b40b3", accentSoft: "#eef2fd", highlight: "#f5b301" },
  richtwerk: { name: "Richtwerk", claim: "Vom Angebot bis zum Richtfest.", accent: "#0f6b55", accentInk: "#0b5240", accentSoft: "#e8f4ef", highlight: "#ffd166" },
  lotrecht: { name: "Lotrecht", claim: "Gerade gebaut. Sauber abgerechnet.", accent: "#e8551c", accentInk: "#b8410f", accentSoft: "#fdefe8", highlight: "#2453e0" },
  gewerkhaus: { name: "Gewerkhaus", claim: "Alle Gewerke. Ein Haus.", accent: "#b8492a", accentInk: "#8f371f", accentSoft: "#fbefe9", highlight: "#3d6b8c" },
};

/** Platzhalter bis zur Namenswahl. */
export const ACTIVE: BrandKey = "bauplattform";
export const BRAND = { key: ACTIVE, ...BRANDS[ACTIVE] };
