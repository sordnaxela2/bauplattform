import { HeroIllustration } from "@/components/illustrations";
import { Photo } from "@/components/Photo";

/** Linke Spalte auf Anmelden/Registrieren: eigene Illustration und drei Kernaussagen. */
export function AuthAside() {
  return (
    <aside className="hidden flex-col justify-between overflow-hidden rounded-lg border border-border bg-surface lg:flex">
      <Photo name="planung" alt="Besprechung über Bauplänen im Baucontainer" className="aspect-[4/3] w-full" fallback={<HeroIllustration className="w-full p-8" />} />
      <ul className="space-y-2.5 p-8 text-[14px] text-ink-2">
        {["Aufträge ohne Konto beschreiben, erst zum Abschicken anmelden", "Mehrere Gewerke als Paket an einen Betrieb vergeben", "Angebote, Nachträge und Rechnungen an einem Ort"].map((t) => (
          <li key={t} className="flex gap-2.5"><span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />{t}</li>
        ))}
      </ul>
    </aside>
  );
}
