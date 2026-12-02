import Link from "next/link";
import { notFound } from "next/navigation";
import { buttonClass } from "@/components/ui";
import { Photo } from "@/components/Photo";

const PHOTO: Record<string, string> = { auftraggeber: "bauherr", handwerker: "handwerk", architekten: "planung", banken: "bank" };
import { AudienceBank, AudienceClient, AudienceContractor, AudiencePlanner } from "@/components/illustrations";

const ICON = { auftraggeber: AudienceClient, handwerker: AudienceContractor, architekten: AudiencePlanner, banken: AudienceBank } as const;
const TAB: Record<string, string> = { auftraggeber: "Bauherren", handwerker: "Handwerk", architekten: "Planung", banken: "Banken" };

const C: Record<string, { title: string; lead: string; points: [string, string][]; cta: [string, string] }> = {
  auftraggeber: { title: "Für Bauträger, Projektentwickler und Bestandshalter", lead: "Ein Arbeitsplatz von der Ausschreibung bis zur Bankauszahlung.", cta: ["Auftrag erstellen", "/auftrag-erstellen"], points: [
    ["Geführte Auftragserstellung", "Gewerkspezifische Fragen erzeugen ein strukturiertes Leistungsverzeichnis. Profis importieren ihr LV aus Excel."],
    ["Preisspiegel", "Positionsweiser Vergleich mit fehlenden Positionen, Ausreißern, Nachlässen und Abweichung zum Budget."],
    ["Vergabe mit Vergabevermerk", "Unveränderbare Vertragsversionen, automatische Absagen, Nachträge mit Freigabe."],
    ["Rechnungsprüfung", "Automatischer Abgleich mit Vertrag, Nachträgen und Vorrechnungen; sachliche, kaufmännische Prüfung und Zahlungsfreigabe getrennt."],
    ["Baukostencontrolling", "Budget, Beauftragung, Nachträge, Rechnungen und Prognose je Gewerk – ohne Doppelzählung."]] },
  handwerker: { title: "Für Handwerks- und Bauunternehmen", lead: "Passende Aufträge finden und schneller abrechnen.", cta: ["Kostenlos registrieren", "/registrieren?rolle=handwerker"], points: [
    ["Passende Ausschreibungen", "Filter nach Gewerk, Umkreis, Volumen und Frist; Einladungen von Auftraggebern."],
    ["Angebot im LV", "Einheitspreise direkt eingeben, Nachlass und Skonto angeben, Angebot verbindlich absenden."],
    ["Abschlagsrechnungen in Minuten", "Mengen oder Prozentstände eingeben – Vertragspreise, Nachträge, Vorrechnungen und Einbehalte rechnet die Software."],
    ["Nachträge", "Nachträge mit Begründung und Terminauswirkung einreichen und den Status verfolgen."]] },
  architekten: { title: "Für Architekten und Bauleitung", lead: "Ausschreibung, Vergabe und Rechnungsprüfung für Ihre Bauherren.", cta: ["Registrieren", "/registrieren"], points: [
    ["LV-Editor", "Tabellarische Bearbeitung mit Titeln, Copy & Paste aus Excel und Versionshistorie."],
    ["Sachliche Rechnungsprüfung", "Prüfschritt mit Begründung, Abgleich mit Aufmaß und Vertrag."],
    ["Projektbeteiligung", "Mehrere Unternehmen arbeiten mit getrennten Rechten an einem Projekt."]] },
  banken: { title: "Für Banken und Investoren", lead: "Transparenz über Mittelverwendung – auf Freigabe des Bauherrn.", cta: ["Kontakt aufnehmen", "/registrieren"], points: [
    ["Projektübersicht", "Budget, Beauftragung, geprüfte Rechnungen, Nachträge und Baufortschritt."],
    ["Mittelabruf", "Geprüfte Rechnungen werden zum Mittelabruf zusammengefasst und als Paket exportiert."],
    ["Export", "Excel-Export und druckfertiger Bericht. Die Bank entscheidet weiterhin selbst über Anerkennung und Auszahlung."]] },
};

export default async function Solution({ params }: { params: Promise<{ segment: string }> }) {
  const { segment } = await params;
  const c = C[segment];
  if (!c) notFound();
  const Icon = ICON[segment as keyof typeof ICON];
  return (
    <div>
      <section className="border-b border-border bg-surface">
        <div className="mx-auto max-w-5xl px-4 py-12 md:px-6 md:py-16">
          <nav className="mb-8 inline-flex flex-wrap gap-1 rounded-full border border-border bg-bg p-1 text-[13px]">
            {Object.keys(C).map((k) => <Link key={k} href={`/loesungen/${k}`} className={k === segment ? "rounded-full bg-surface px-3 py-1 font-medium text-ink shadow-xs" : "rounded-full px-3 py-1 text-ink-2 hover:text-ink"}>{TAB[k]}</Link>)}
          </nav>
          <div className="grid items-center gap-8 md:grid-cols-[1fr_auto]">
            <div>
              <h1 className="max-w-2xl text-[32px] font-bold leading-[1.05] md:text-[46px]">{c.title}</h1>
              <p className="mt-3 max-w-xl text-[16px] text-ink-2">{c.lead}</p>
              <Link href={c.cta[1]} className={buttonClass("primary", "lg", "mt-7")}>{c.cta[0]}</Link>
            </div>
            <Photo name={PHOTO[segment]} alt={c.title} className="aspect-[3/2] w-full rounded-lg md:w-[420px]" fallback={<Icon className="hidden h-40 w-40 md:block" />} />
          </div>
        </div>
      </section>
      <section className="mx-auto max-w-5xl px-4 py-14 md:px-6">
        <dl className="grid gap-x-10 gap-y-10 sm:grid-cols-2">{c.points.map(([t, d], i) => (
          <div key={t} className="border-t border-ink pt-5">
            <span className="font-display text-[26px] font-bold leading-none text-brand tabular">0{i + 1}</span>
            <dt className="mt-4 font-semibold">{t}</dt><dd className="mt-1.5 text-[13.5px] leading-relaxed text-ink-2">{d}</dd>
          </div>
        ))}</dl>
      </section>
    </div>
  );
}
