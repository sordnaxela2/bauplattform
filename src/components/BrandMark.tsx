import { BRAND, type BrandKey } from "@/lib/brand";

/** Bildzeichen der Marke (SVG, eigene Entwürfe). */
export function BrandMark({ size = 28, brand = BRAND.key, className }: { size?: number; brand?: BrandKey; className?: string }) {
  const c = { bauplattform: "#111113", bautakt: "#1f3fd1", richtwerk: "#0f6b55", lotrecht: "#1c1c1f", gewerkhaus: "#b8492a" }[brand];
  return (
    <svg width={size} height={size} viewBox="0 0 44 44" aria-hidden className={className}>
      <rect width="44" height="44" rx="11" fill={c} />
      {(brand === "bautakt" || brand === "bauplattform") && <>
        <rect x="10" y="26" width="7" height="8" rx="2" fill="#fff" /><rect x="18.5" y="19" width="7" height="15" rx="2" fill="#fff" opacity=".85" /><rect x="27" y="11" width="7" height="23" rx="2" fill="#fff" opacity=".7" />
      </>}
      {brand === "richtwerk" && <>
        <path d="M10 30 L22 14 L34 30" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round" /><path d="M22 14 V8" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M22 8 l5 2.5 -5 2.5z" fill="#ffd166" /><path d="M14 30 H30" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" />
      </>}
      {brand === "lotrecht" && <>
        <path d="M22 7 V17" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" /><circle cx="22" cy="20" r="3.2" fill="none" stroke="#fff" strokeWidth="2.4" /><path d="M15 24 H29 L22 37 Z" fill="#ff6a2b" />
      </>}
      {brand === "gewerkhaus" && <>
        <path d="M22 9 L34 19 H10 Z" fill="#fff" /><rect x="11" y="21" width="10" height="6" rx="1.5" fill="#fff" /><rect x="23" y="21" width="10" height="6" rx="1.5" fill="#fff" opacity=".8" />
        <rect x="11" y="29" width="10" height="6" rx="1.5" fill="#fff" opacity=".8" /><rect x="23" y="29" width="10" height="6" rx="1.5" fill="#fff" opacity=".6" />
      </>}
    </svg>
  );
}
