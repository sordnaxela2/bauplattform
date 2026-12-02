import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Bauplattform – Ausschreibung, Vergabe und Abrechnung", template: "%s · Bauplattform" },
  description: "Bauaufträge ausschreiben, Angebote vergleichen, Aufträge abwickeln und Baukosten steuern.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="de"><body>{children}</body></html>;
}
