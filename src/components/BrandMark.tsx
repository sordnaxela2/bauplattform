import { BRAND, BRANDS, type BrandKey } from "@/lib/brand";

/** Bildzeichen der Marke (SVG, eigene Entwürfe, bewusst schlicht und geometrisch). */
export function BrandMark({ size = 28, brand = BRAND.key, className }: { size?: number; brand?: BrandKey; className?: string }) {
  const b = BRANDS[brand];
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden className={className}>
      {(brand === "baukontor" || brand === "bauplattform") && <>
        {/* Kontorbuch: Rahmen, Spalte, zwei Buchungszeilen */}
        <rect width="40" height="40" rx="6" fill={b.accent} />
        <path d="M11 10 H29 V30 H11 Z" fill="none" stroke="#fff" strokeWidth="2.6" />
        <path d="M17 10 V30" stroke="#fff" strokeWidth="2.6" />
        <path d="M20.5 17 H26" stroke={b.highlight} strokeWidth="2.6" /><path d="M20.5 23 H26" stroke="#fff" strokeWidth="2.6" />
      </>}
      {brand === "fugenlos" && <>
        {/* Zwei Bauteile, ohne Fuge verbunden */}
        <rect width="40" height="40" rx="6" fill={b.highlight} />
        <path d="M9 12 H24 V20 H31 V28 H16 V20 H9 Z" fill={b.accent} />
      </>}
      {brand === "gewerkt" && <>
        {/* G aus Winkel und Balken, Sicherheitsgelb */}
        <rect width="40" height="40" rx="6" fill={b.accent} />
        <path d="M29 11 H11 V29 H29 V20 H21" fill="none" stroke={b.highlight} strokeWidth="4" strokeLinejoin="miter" />
      </>}
      {brand === "quader" && <>
        {/* Isometrischer Quader */}
        <rect width="40" height="40" rx="6" fill={b.accent} />
        <path d="M20 8 L31 14 V27 L20 33 L9 27 V14 Z" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinejoin="round" />
        <path d="M9 14 L20 20 L31 14 M20 20 V33" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinejoin="round" />
        <path d="M20 8 L31 14 L20 20 L9 14 Z" fill={b.highlight} opacity=".35" />
      </>}
      {brand === "tekto" && <>
        {/* Träger auf Stütze */}
        <rect width="40" height="40" rx="6" fill={b.accent} />
        <path d="M9 12 H31 V17 H9 Z" fill="#fff" /><path d="M17.5 17 H22.5 V31 H17.5 Z" fill="#fff" /><path d="M13 31 H27" stroke={b.highlight} strokeWidth="3" />
      </>}
      {brand === "ortwerk" && <>
        {/* Ortsmarke aus Bauteilen */}
        <rect width="40" height="40" rx="6" fill={b.accent} />
        <path d="M11 9 H29 V24 L20 33 L11 24 Z" fill="#fff" /><rect x="16" y="14" width="8" height="8" fill={b.highlight} />
      </>}
      {brand === "kalk" && <>
        {/* K aus drei Steinen */}
        <rect width="40" height="40" rx="6" fill={b.accent} />
        <rect x="10" y="9" width="6" height="22" fill="#fff" /><path d="M18 20 L28 9 H31 L21 20 Z" fill="#fff" /><path d="M18 20 L28 31 H31 L21 20 Z" fill={b.highlight} />
      </>}
    </svg>
  );
}
