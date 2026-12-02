import { Alert } from "@/components/ui";

export const metadata = { title: "Preise" };

const PLANS = [
  ["Handwerk Basis", "0 €", ["Unternehmensprofil", "Teilnahme an öffentlichen Ausschreibungen", "Angebote online abgeben", "Rechnungen zu Plattform-Aufträgen"]],
  ["Handwerk Pro", "auf Anfrage", ["Alles aus Basis", "Rechnungssoftware für eigene Kunden", "Erweiterte KI-Funktionen", "Mehrere Mitarbeitende"]],
  ["Auftraggeber", "auf Anfrage", ["Unbegrenzte Ausschreibungen", "Preisspiegel und Vergabe", "Rechnungsprüfung und Controlling", "Bankreporting"]],
] as const;

export default function Pricing() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-14">
      <h1 className="text-2xl font-semibold">Preise</h1>
      <p className="mt-2 text-ink-2">Keine Provision auf vergebene Bauaufträge. Sie zahlen für Software, nicht für Kontakte.</p>
      <div className="mt-4"><Alert tone="warn">Die Tarife sind in Vorbereitung. Aktuell ist die Nutzung in der Testphase kostenlos; Abonnements werden noch nicht abgerechnet.</Alert></div>
      <div className="mt-8 grid gap-4 md:grid-cols-3">{PLANS.map(([n, p, f]) => (
        <div key={n} className="rounded-lg border border-border bg-surface p-5"><div className="font-medium">{n}</div><div className="mt-2 text-2xl font-semibold">{p}</div><ul className="mt-4 space-y-1.5 text-sm text-ink-2">{f.map((x) => <li key={x}>✓ {x}</li>)}</ul></div>
      ))}</div>
    </div>
  );
}
