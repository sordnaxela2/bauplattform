import Link from "next/link";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { buttonClass } from "@/components/ui";
import { formatEUR } from "@/lib/money";
import { TradeSearch } from "@/components/TradeSearch";

export const dynamic = "force-dynamic";

export default async function Home() {
  const trades = await db.select({ id: schema.trades.id, key: schema.trades.key, name: schema.trades.name, keywords: schema.trades.keywords, parentId: schema.trades.parentId }).from(schema.trades).where(eq(schema.trades.active, true));
  const latest = await db.select({ t: schema.tenders, trade: schema.trades.name, city: schema.projects.city }).from(schema.tenders)
    .innerJoin(schema.trades, eq(schema.trades.id, schema.tenders.tradeId)).innerJoin(schema.projects, eq(schema.projects.id, schema.tenders.projectId))
    .where(and(eq(schema.tenders.status, "published"), inArray(schema.tenders.visibility, ["public", "mixed"]))).orderBy(desc(schema.tenders.publishedAt)).limit(5);
  const [stats] = await db.select({ contractors: sql<number>`(select count(*) from organizations where kind in ('contractor','both'))`, tenders: sql<number>`(select count(*) from tenders where status='published')` }).from(sql`(select 1) x`);

  const popular = (await db.select({ key: schema.trades.key, name: schema.trades.name }).from(schema.trades)
    .where(and(eq(schema.trades.active, true), eq(schema.trades.hasQuestionnaire, true))).orderBy(schema.trades.sortOrder)).filter((t) => !t.key.startsWith("_")).slice(0, 8);

  return (
    <div>
      <section className="border-b border-border bg-surface">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 md:grid-cols-[1.2fr_1fr] md:py-20">
          <div>
            <p className="text-sm font-medium text-brand">Für Bauträger, Bestandshalter, Architekten und Handwerksbetriebe</p>
            <h1 className="mt-3 max-w-xl text-3xl font-semibold leading-tight tracking-tight md:text-[40px]">Bauaufträge ausschreiben, vergeben und abrechnen. An einem Ort.</h1>
            <p className="mt-4 max-w-lg text-[15px] text-ink-2">Vom ersten Gedanken bis zum Bankreport: geführte Auftragserstellung, professionelles Leistungsverzeichnis, Preisspiegel, Nachträge, Abschlagsrechnungen und Baukostencontrolling.</p>
            <div className="mt-6 max-w-lg"><TradeSearch trades={trades} /></div>
            <div className="mt-4 flex flex-wrap gap-2 text-sm">
              <Link href="/auftrag-erstellen" className={buttonClass("primary", "sm")}>Auftrag kostenlos erstellen</Link>
              <Link href="/auftrag-erstellen?modus=professional" className={buttonClass("secondary", "sm")}>LV importieren</Link>
              <Link href="/auftrag-erstellen?modus=ai" className={buttonClass("secondary", "sm")}>Vorhaben beschreiben (KI)</Link>
              <Link href="/auftraege" className={buttonClass("ghost", "sm")}>Als Handwerker Aufträge finden →</Link>
            </div>
          </div>
          <div className="rounded-lg border border-border bg-bg p-4">
            <div className="mb-3 flex items-center justify-between text-sm"><span className="font-medium">Aktuelle Ausschreibungen</span><Link href="/auftraege" className="text-brand">Alle ansehen</Link></div>
            <ul className="divide-y divide-border">
              {latest.map(({ t, trade, city }) => (
                <li key={t.id} className="py-2.5"><Link href={`/auftraege/${t.id}`} className="block hover:text-brand">
                  <div className="text-sm font-medium leading-snug">{t.title}</div>
                  <div className="mt-0.5 text-xs text-ink-3">{trade} · {city}{t.estimatedVolumeCents ? ` · ca. ${formatEUR(t.estimatedVolumeCents, { compact: true })}` : ""}</div>
                </Link></li>
              ))}
              {!latest.length && <li className="py-6 text-center text-sm text-ink-3">Noch keine öffentlichen Ausschreibungen.</li>}
            </ul>
            <div className="mt-3 grid grid-cols-2 gap-3 border-t border-border pt-3 text-xs text-ink-3"><div><span className="block text-base font-semibold text-ink">{stats.tenders}</span>offene Ausschreibungen</div><div><span className="block text-base font-semibold text-ink">{stats.contractors}</span>Handwerksbetriebe</div></div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pt-14">
        <div className="flex items-end justify-between gap-3"><h2 className="text-lg font-semibold">Beliebte Leistungen</h2><Link href="/leistungen" className="text-sm text-brand">Alle Leistungen →</Link></div>
        <p className="mt-1 text-sm text-ink-2">Ohne Anmeldung loslegen. Ein Konto brauchen Sie erst zum Abschicken.</p>
        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {popular.map((t) => (
            <Link key={t.key} href={`/auftrag-erstellen?gewerk=${t.key}&quelle=kategorie`} className="rounded-lg border border-border bg-surface p-3 text-sm font-medium hover:border-brand hover:text-brand">{t.name}</Link>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14">
        <h2 className="text-lg font-semibold">So funktioniert es</h2>
        <ol className="mt-6 grid gap-6 md:grid-cols-4">
          {[
            ["Vorhaben beschreiben", "Verständliche Fragen je Gewerk, jederzeit „Noch nicht bekannt“. Profis importieren ihr LV."],
            ["Leistungsverzeichnis prüfen", "Aus Ihren Antworten entstehen Positionen mit Mengen und Einheiten. Geschätztes ist markiert."],
            ["Angebote vergleichen", "Preisspiegel mit fehlenden Positionen, Ausreißern und Abweichung zum Budget."],
            ["Abwickeln und steuern", "Nachträge, Abschlagsrechnungen, Freigaben, Zahlungsstatus, Baukosten und Bankreport."],
          ].map(([t, d], i) => (
            <li key={t} className="border-t-2 border-ink pt-3"><div className="text-xs text-ink-3">Schritt {i + 1}</div><div className="mt-1 font-medium">{t}</div><p className="mt-1 text-sm text-ink-2">{d}</p></li>
          ))}
        </ol>
      </section>

      <section className="border-y border-border bg-surface">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-14 md:grid-cols-3">
          <div><h3 className="font-medium">Für Auftraggeber</h3><p className="mt-2 text-sm text-ink-2">Ausschreibungen für ein Gewerk oder ein ganzes Projekt, Vergabevermerk, unveränderbare Vertragsversionen, Rechnungsprüfung mit Vier-Augen-Prinzip und Baukostenprognose ohne Doppelzählung.</p><Link className="mt-3 inline-block text-sm text-brand" href="/loesungen/auftraggeber">Mehr erfahren →</Link></div>
          <div><h3 className="font-medium">Für Handwerksbetriebe</h3><p className="mt-2 text-sm text-ink-2">Passende Aufträge finden, Angebote direkt im LV bepreisen und Abschlagsrechnungen aus Vertrag und Aufmaß erzeugen – auch für eigene Kunden außerhalb der Plattform.</p><Link className="mt-3 inline-block text-sm text-brand" href="/loesungen/handwerker">Mehr erfahren →</Link></div>
          <div><h3 className="font-medium">Für Banken</h3><p className="mt-2 text-sm text-ink-2">Freigegebener Einblick in Baukosten, geprüfte Rechnungen, Nachträge und Baufortschritt. Mittelabrufe als Reporting-Paket in PDF und Excel.</p><Link className="mt-3 inline-block text-sm text-brand" href="/loesungen/banken">Mehr erfahren →</Link></div>
        </div>
      </section>
    </div>
  );
}
