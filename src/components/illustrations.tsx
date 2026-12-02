/**
 * Eigene Illustrationen (inline SVG, keine Fremdbilder). Farben über Design-Tokens,
 * damit sie bei einem Markenwechsel automatisch mitgehen.
 */
const B = "var(--color-brand)";
const BS = "var(--color-brand-soft)";
const H = "var(--color-highlight)";
const INK = "#111113";
const LINE = "#d4d4d8";
const SOFT = "#f4f4f5";

/** Startseite: Gebäude im Bau mit Kran, Plan-Raster und den drei Kernschritten als schwebende Karten. */
export function HeroIllustration({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 560 440" role="img" aria-label="Illustration: Gebäude im Bau mit Ausschreibung, Angeboten und Rechnung" className={className}>
      <defs>
        <pattern id="hero-grid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="#e8e8eb" strokeWidth="1" /></pattern>
        <linearGradient id="hero-fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#fff" /></linearGradient>
        <filter id="hero-shadow" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="8" stdDeviation="10" floodColor="#101014" floodOpacity=".10" /></filter>
      </defs>
      <rect x="0" y="0" width="560" height="440" rx="28" fill="url(#hero-grid)" />
      <rect x="0" y="300" width="560" height="140" fill="url(#hero-fade)" />
      {/* Boden */}
      <rect x="70" y="352" width="420" height="6" rx="3" fill={LINE} />
      {/* Kran */}
      <g stroke={INK} strokeWidth="3" fill="none" strokeLinecap="round">
        <path d="M118 352 V92" /><path d="M132 352 V92" />
        {[...Array(10)].map((_, i) => <path key={i} d={`M118 ${352 - i * 26} L132 ${326 - i * 26}`} strokeWidth="1.6" />)}
        <path d="M96 92 H330" /><path d="M125 92 L125 70" /><path d="M125 70 L96 92" strokeWidth="1.6" /><path d="M125 70 L250 92" strokeWidth="1.6" />
        <path d="M296 92 V146" strokeWidth="1.6" />
      </g>
      <rect x="84" y="88" width="16" height="12" rx="2" fill={INK} />
      <rect x="282" y="146" width="28" height="18" rx="3" fill={H} />
      {/* Gebäude: fertige Geschosse und Rohbau */}
      <rect x="210" y="236" width="220" height="116" rx="4" fill="#fff" stroke={INK} strokeWidth="3" />
      {[0, 1, 2, 3].map((c) => [0, 1].map((r) => <rect key={`${c}-${r}`} x={226 + c * 50} y={252 + r * 48} width="34" height="30" rx="3" fill={r === 1 && c === 1 ? B : BS} stroke={INK} strokeWidth="2" />))}
      <rect x="292" y="314" width="28" height="38" rx="2" fill={INK} />
      <g stroke={INK} strokeWidth="3" fill="none" strokeLinejoin="round">
        <path d="M210 236 V176 H430 V236" strokeDasharray="0" />
        <path d="M262 176 V236 M318 176 V236 M374 176 V236" strokeWidth="2" />
        <path d="M200 176 H440" />
      </g>
      <path d="M210 176 V150 M430 176 V150" stroke={INK} strokeWidth="2" strokeDasharray="4 5" />
      {/* Karte: Ausschreibung */}
      <g filter="url(#hero-shadow)" transform="translate(340 40)">
        <rect width="190" height="96" rx="14" fill="#fff" />
        <rect x="16" y="16" width="26" height="26" rx="7" fill={BS} /><path d="M23 29 h12 M23 24 h12 M23 34 h8" stroke={B} strokeWidth="2.2" strokeLinecap="round" />
        <rect x="52" y="18" width="86" height="8" rx="4" fill={INK} /><rect x="52" y="32" width="60" height="6" rx="3" fill={LINE} />
        <rect x="16" y="56" width="158" height="6" rx="3" fill={SOFT} /><rect x="16" y="56" width="110" height="6" rx="3" fill={B} />
        <rect x="16" y="72" width="70" height="8" rx="4" fill={LINE} />
      </g>
      {/* Karte: Angebote vergleichen */}
      <g filter="url(#hero-shadow)" transform="translate(24 176)">
        <rect width="168" height="112" rx="14" fill="#fff" />
        <rect x="16" y="16" width="70" height="8" rx="4" fill={INK} />
        {[[0, 52, false], [1, 38, true], [2, 60, false]].map(([i, h, best]) => (
          <rect key={String(i)} x={24 + Number(i) * 44} y={96 - Number(h)} width="28" height={Number(h)} rx="5" fill={best ? B : BS} />
        ))}
        <circle cx="82" cy="46" r="10" fill={H} /><path d="M77 46 l3.5 3.5 6-7" stroke={INK} strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      {/* Karte: Rechnung freigegeben */}
      <g filter="url(#hero-shadow)" transform="translate(380 300)">
        <rect width="156" height="84" rx="14" fill="#fff" />
        <rect x="16" y="16" width="54" height="8" rx="4" fill={INK} /><rect x="16" y="32" width="90" height="6" rx="3" fill={LINE} /><rect x="16" y="44" width="72" height="6" rx="3" fill={LINE} />
        <rect x="16" y="58" width="64" height="14" rx="7" fill="#ecf8f0" /><circle cx="27" cy="65" r="3" fill="#15803d" /><rect x="35" y="62" width="38" height="6" rx="3" fill="#15803d" opacity=".5" />
      </g>
    </svg>
  );
}

type IconProps = { className?: string };
const frame = (children: React.ReactNode, label: string, className?: string) => (
  <svg viewBox="0 0 96 96" role="img" aria-label={label} className={className}>
    <rect width="96" height="96" rx="22" fill={BS} />
    {children}
  </svg>
);

/** Schritt 1: Vorhaben beschreiben (Klemmbrett mit Checkliste). */
export function StepDescribe({ className }: IconProps) {
  return frame(<>
    <rect x="26" y="20" width="44" height="58" rx="7" fill="#fff" stroke={INK} strokeWidth="2.6" />
    <rect x="38" y="15" width="20" height="10" rx="4" fill={INK} />
    {[36, 48, 60].map((y, i) => <g key={y}><rect x="33" y={y - 4} width="8" height="8" rx="2.5" fill={i < 2 ? B : "#fff"} stroke={i < 2 ? B : INK} strokeWidth="2" />{i < 2 && <path d={`M35 ${y} l1.8 1.8 3.2-3.6`} stroke="#fff" strokeWidth="1.8" fill="none" strokeLinecap="round" />}<rect x="45" y={y - 2} width={i === 2 ? 12 : 18} height="4" rx="2" fill={LINE} /></g>)}
  </>, "Vorhaben beschreiben", className);
}
/** Schritt 2: Leistungsverzeichnis (Tabelle mit Positionen). */
export function StepBoq({ className }: IconProps) {
  return frame(<>
    <rect x="18" y="24" width="60" height="48" rx="7" fill="#fff" stroke={INK} strokeWidth="2.6" />
    <path d="M18 36 H78" stroke={INK} strokeWidth="2.6" /><path d="M34 36 V72 M62 36 V72" stroke={LINE} strokeWidth="2" />
    {[44, 52, 60].map((y) => <g key={y}><rect x="23" y={y - 1.5} width="7" height="3" rx="1.5" fill={INK} /><rect x="38" y={y - 1.5} width="18" height="3" rx="1.5" fill={LINE} /><rect x="66" y={y - 1.5} width="8" height="3" rx="1.5" fill={B} /></g>)}
  </>, "Leistungsverzeichnis", className);
}
/** Schritt 3: Angebote vergleichen (Balken mit bestem Angebot). */
export function StepCompare({ className }: IconProps) {
  return frame(<>
    <path d="M20 74 H76" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
    <rect x="26" y="40" width="12" height="34" rx="3" fill="#fff" stroke={INK} strokeWidth="2.4" />
    <rect x="42" y="50" width="12" height="24" rx="3" fill={B} stroke={INK} strokeWidth="2.4" />
    <rect x="58" y="32" width="12" height="42" rx="3" fill="#fff" stroke={INK} strokeWidth="2.4" />
    <circle cx="48" cy="34" r="8" fill={H} stroke={INK} strokeWidth="2.2" /><path d="M44.5 34 l2.5 2.5 4.5-5" stroke={INK} strokeWidth="2.2" fill="none" strokeLinecap="round" />
  </>, "Angebote vergleichen", className);
}
/** Schritt 4: Abwickeln und steuern (Rechnung mit Freigabe und Verlauf). */
export function StepManage({ className }: IconProps) {
  return frame(<>
    <path d="M28 18 H62 L70 26 V78 L64 74 L58 78 L52 74 L46 78 L40 74 L34 78 L28 74 Z" fill="#fff" stroke={INK} strokeWidth="2.6" strokeLinejoin="round" />
    <rect x="35" y="30" width="20" height="4" rx="2" fill={INK} /><rect x="35" y="40" width="26" height="3" rx="1.5" fill={LINE} /><rect x="35" y="48" width="22" height="3" rx="1.5" fill={LINE} />
    <circle cx="58" cy="60" r="9" fill="#ecf8f0" stroke="#15803d" strokeWidth="2.2" /><path d="M54 60 l3 3 5-6" stroke="#15803d" strokeWidth="2.4" fill="none" strokeLinecap="round" />
  </>, "Abwickeln und steuern", className);
}

/** Zielgruppe: Auftraggeber (Gebäude mit Fahne). */
export function AudienceClient({ className }: IconProps) {
  return frame(<>
    <rect x="24" y="34" width="34" height="44" rx="4" fill="#fff" stroke={INK} strokeWidth="2.6" />
    <rect x="58" y="50" width="16" height="28" rx="3" fill={B} stroke={INK} strokeWidth="2.6" />
    {[0, 1, 2].map((r) => [0, 1].map((c) => <rect key={`${r}${c}`} x={31 + c * 12} y={42 + r * 10} width="7" height="6" rx="1.5" fill={BS} stroke={INK} strokeWidth="1.6" />))}
    <path d="M41 34 V18" stroke={INK} strokeWidth="2.4" strokeLinecap="round" /><path d="M41 18 l11 4 -11 4z" fill={H} stroke={INK} strokeWidth="1.8" strokeLinejoin="round" />
  </>, "Auftraggeber", className);
}
/** Zielgruppe: Handwerksbetriebe (Helm und Wasserwaage). */
export function AudienceContractor({ className }: IconProps) {
  return frame(<>
    <path d="M24 56 C24 38 34 28 48 28 C62 28 72 38 72 56 Z" fill={H} stroke={INK} strokeWidth="2.6" strokeLinejoin="round" />
    <path d="M44 28 V44 M52 28 V44" stroke={INK} strokeWidth="2.2" />
    <rect x="18" y="56" width="60" height="7" rx="3.5" fill="#fff" stroke={INK} strokeWidth="2.6" />
    <rect x="26" y="70" width="44" height="10" rx="3" fill="#fff" stroke={INK} strokeWidth="2.4" /><rect x="44" y="73" width="8" height="4" rx="2" fill={B} />
  </>, "Handwerksbetriebe", className);
}
/** Zielgruppe: Planer (Zeichendreieck und Plan). */
export function AudiencePlanner({ className }: IconProps) {
  return frame(<>
    <rect x="18" y="26" width="52" height="44" rx="5" fill="#fff" stroke={INK} strokeWidth="2.6" />
    <path d="M26 60 V36 H48 V48 H60 V60 Z" fill="none" stroke={B} strokeWidth="2.4" strokeLinejoin="round" />
    <path d="M52 74 L78 48 V74 Z" fill={H} stroke={INK} strokeWidth="2.4" strokeLinejoin="round" /><path d="M66 74 V62 L72 68" stroke={INK} strokeWidth="1.8" fill="none" />
  </>, "Planer und Architekten", className);
}
/** Zielgruppe: Banken (Gebäude mit Säulen und Kurve). */
export function AudienceBank({ className }: IconProps) {
  return frame(<>
    <path d="M20 38 L48 22 L76 38 Z" fill="#fff" stroke={INK} strokeWidth="2.6" strokeLinejoin="round" />
    {[28, 42, 56, 68].map((x) => <rect key={x} x={x - 2} y="40" width="6" height="26" rx="2" fill={x === 42 ? B : "#fff"} stroke={INK} strokeWidth="2" />)}
    <rect x="18" y="66" width="60" height="8" rx="3" fill="#fff" stroke={INK} strokeWidth="2.6" />
  </>, "Banken", className);
}

/** Leerer Zustand: leerer Plan mit Stift. */
export function EmptyPlan({ className }: IconProps) {
  return (
    <svg viewBox="0 0 160 110" role="img" aria-label="Noch nichts vorhanden" className={className}>
      <rect x="18" y="14" width="106" height="78" rx="10" fill="#fff" stroke={LINE} strokeWidth="2" />
      <path d="M18 34 H124" stroke={LINE} strokeWidth="2" strokeDasharray="4 5" /><path d="M50 14 V92" stroke={LINE} strokeWidth="2" strokeDasharray="4 5" />
      <circle cx="36" cy="24" r="4" fill={BS} />
      <g transform="rotate(-35 124 74)"><rect x="96" y="68" width="52" height="12" rx="4" fill={H} stroke={INK} strokeWidth="2" /><path d="M148 68 L160 74 L148 80 Z" fill="#fff" stroke={INK} strokeWidth="2" strokeLinejoin="round" /></g>
    </svg>
  );
}
