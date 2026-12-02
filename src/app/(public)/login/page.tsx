import Link from "next/link";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Anmelden" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <div className="mx-auto max-w-[400px] px-4 py-16 md:py-24">
      <div className="rounded-xl border border-border bg-surface p-6 shadow-card md:p-8">
      <h1 className="text-[22px] font-semibold tracking-tight">Anmelden</h1>
      <p className="mt-1 text-sm text-ink-2">Noch kein Zugang? <Link href={`/registrieren${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="text-brand">Kostenlos registrieren</Link></p>
      <LoginForm next={next} />
      </div>
      <div className="mt-6 rounded-md border border-dashed border-border-strong p-4 text-xs text-ink-2">
        <div className="mb-1 font-medium text-ink">Demo-Zugänge (Passwort: demo1234)</div>
        <ul className="space-y-0.5 font-mono">
          <li>anna.bauer@demo.bau – Bauträger (Inhaberin)</li>
          <li>markus.klein@demo.bau – Bauleitung</li>
          <li>sabine.wolf@demo.bau – Kaufm. Prüfung</li>
          <li>info@schneider.demo.bau – Trockenbaubetrieb</li>
          <li>kredit@musterbank.demo.bau – Bank</li>
          <li>admin@demo.bau – Plattform-Admin</li>
        </ul>
      </div>
    </div>
  );
}
