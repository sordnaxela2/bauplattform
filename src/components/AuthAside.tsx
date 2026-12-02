import { HeroIllustration } from "@/components/illustrations";

/** Linke Spalte auf Anmelden/Registrieren: eigene Illustration und drei Kernaussagen. */
export function AuthAside() {
  return (
    <aside className="hidden flex-col justify-between rounded-xl bg-brand-soft p-8 lg:flex">
      <HeroIllustration className="w-full" />
      <ul className="mt-6 space-y-2.5 text-[14px] text-ink-2">
        {["Aufträge ohne Konto beschreiben, erst zum Abschicken anmelden", "Mehrere Gewerke als Paket an einen Betrieb vergeben", "Angebote, Nachträge und Rechnungen an einem Ort"].map((t) => (
          <li key={t} className="flex gap-2.5"><span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />{t}</li>
        ))}
      </ul>
    </aside>
  );
}
