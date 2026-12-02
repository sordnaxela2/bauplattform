import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/archivo/wdth.css";
import "./globals.css";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = {
  title: { default: `${BRAND.name} – Ausschreibung, Vergabe und Abrechnung`, template: `%s · ${BRAND.name}` },
  description: "Bauaufträge ausschreiben, Angebote vergleichen, Aufträge abwickeln und Baukosten steuern.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // Markenfarben aus src/lib/brand.ts (überschreiben die Standard-Tokens aus globals.css)
  const vars = { "--color-brand": BRAND.accent, "--color-brand-ink": BRAND.accentInk, "--color-brand-soft": BRAND.accentSoft, "--color-highlight": BRAND.highlight } as React.CSSProperties;
  return <html lang="de" style={vars}><body>{children}</body></html>;
}
