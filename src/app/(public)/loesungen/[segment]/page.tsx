import Link from "next/link";
import { notFound } from "next/navigation";
import { buttonClass } from "@/components/ui";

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
  return (
    <div className="mx-auto max-w-4xl px-4 py-14">
      <nav className="mb-6 flex gap-4 text-sm text-ink-3">{Object.keys(C).map((k) => <Link key={k} href={`/loesungen/${k}`} className={k === segment ? "text-ink" : ""}>{C[k].title.split(" ")[1]}</Link>)}</nav>
      <h1 className="text-2xl font-semibold tracking-tight">{c.title}</h1>
      <p className="mt-2 text-ink-2">{c.lead}</p>
      <dl className="mt-8 grid gap-6 sm:grid-cols-2">{c.points.map(([t, d]) => <div key={t} className="border-t border-border pt-3"><dt className="font-medium">{t}</dt><dd className="mt-1 text-sm text-ink-2">{d}</dd></div>)}</dl>
      <Link href={c.cta[1]} className={buttonClass("primary", "md", "mt-8")}>{c.cta[0]}</Link>
    </div>
  );
}
