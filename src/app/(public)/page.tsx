import Link from "next/link";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { buttonClass } from "@/components/ui";
import { formatEUR } from "@/lib/money";
import { TradeSearch } from "@/components/TradeSearch";
import { BRAND } from "@/lib/brand";
import { HeroIllustration, StepDescribe, StepBoq, StepCompare, StepManage, AudienceClient, AudienceContractor, AudiencePlanner, AudienceBank } from "@/components/illustrations";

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
      {/* Hero: links Frage und Suche, rechts eigene Illustration */}
      <section className="relative overflow-hidden border-b border-border bg-surface">
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(55%_60%_at_85%_10%,var(--color-brand-soft),transparent)]" />
        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 pb-14 pt-12 md:px-6 md:pb-20 md:pt-16 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-[12.5px] text-ink-2 shadow-xs">
              <span className="h-1.5 w-1.5 rounded-full bg-ok" />Kostenlos und unverbindlich · Konto erst zum Abschicken
            </p>
            <h1 className="mt-6 max-w-xl text-[34px] font-semibold leading-[1.08] tracking-[-0.03em] md:text-[46px]">Bauaufträge <span className="text-brand">ausschreiben, vergeben</span> und abrechnen.</h1>
            <p className="mt-5 max-w-lg text-[16px] leading-relaxed text-ink-2">{BRAND.claim} Beschreiben Sie Ihr Vorhaben, bündeln Sie Gewerke zu Paketen und behalten Sie Angebote, Nachträge, Rechnungen und Baukosten im Blick.</p>
            <div className="mt-7 max-w-xl"><TradeSearch trades={trades} /></div>
            <div className="mt-3 flex max-w-xl flex-wrap gap-2">
              {popular.slice(0, 6).map((t) => (
                <Link key={t.key} href={`/auftrag-erstellen?gewerk=${t.key}&quelle=kategorie`} className="rounded-full border border-border bg-surface px-3 py-1 text-[13px] text-ink-2 transition-colors hover:border-border-strong hover:text-ink">{t.name}</Link>
              ))}
            </div>
            <div className="mt-7 flex flex-wrap gap-2">
              <Link href="/auftrag-erstellen" className={buttonClass("primary", "lg")}>Auftrag kostenlos erstellen</Link>
              <Link href="/auftrag-erstellen?modus=ai" className={buttonClass("secondary", "lg")}>Mit KI beschreiben</Link>
            </div>
            <p className="mt-4 text-[13px] text-ink-3">
              <Link href="/auftrag-erstellen?modus=professional" className="hover:text-ink">LV importieren</Link>
              <span className="mx-2">·</span>
              <Link href="/auftraege" className="hover:text-ink">Als Handwerksbetrieb Aufträge finden</Link>
            </p>
          </div>
          <HeroIllustration className="mx-auto hidden w-full max-w-[540px] sm:block" />
        </div>
      </section>

      {/* Kennzahlen */}
      <section className="border-b border-border bg-surface">
        <div className="mx-auto grid max-w-6xl grid-cols-2 divide-x divide-border px-4 md:grid-cols-4 md:px-6">
          {[
            [String(stats.tenders), "offene Ausschreibungen"],
            [String(stats.contractors), "Handwerksbetriebe"],
            ["6 Schritte", "vom Vorhaben zum Auftrag"],
            ["Kostenlos", "in der Testphase"],
          ].map(([v, l]) => (
            <div key={l} className="px-4 py-6 text-center md:py-8"><div className="text-[22px] font-semibold tracking-tight tabular">{v}</div><div className="mt-0.5 text-[13px] text-ink-3">{l}</div></div>
          ))}
        </div>
      </section>

      {/* So funktioniert es */}
      <section className="mx-auto max-w-6xl px-4 pt-20 md:px-6">
        <div className="max-w-xl">
          <h2 className="text-[26px] font-semibold tracking-tight">So funktioniert es</h2>
          <p className="mt-2 text-[15px] text-ink-2">Strukturierte Fragen statt leerer Formulare. Aus Ihren Antworten entsteht ein Leistungsverzeichnis, das Betriebe direkt bepreisen.</p>
        </div>
        <ol className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {([
            [StepDescribe, "Vorhaben beschreiben", "Verständliche Fragen je Gewerk, jederzeit „Noch nicht bekannt“. Profis importieren ihr LV."],
            [StepBoq, "Leistungsverzeichnis prüfen", "Positionen mit Mengen und Einheiten. Geschätztes ist markiert."],
            [StepCompare, "Angebote vergleichen", "Preisspiegel mit fehlenden Positionen, Ausreißern und Abweichung zum Budget."],
            [StepManage, "Abwickeln und steuern", "Nachträge, Abschlagsrechnungen, Freigaben, Baukosten und Bankreport."],
          ] as const).map(([Icon, t, d], i) => (
            <li key={t} className="relative rounded-lg border border-border bg-surface p-5 shadow-card">
              <span className="absolute right-4 top-4 text-[12px] font-semibold text-ink-3 tabular">0{i + 1}</span>
              <Icon className="h-14 w-14" />
              <div className="mt-4 font-semibold">{t}</div>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-2">{d}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Beliebte Leistungen und aktuelle Ausschreibungen */}
      <section className="mx-auto grid max-w-6xl gap-10 px-4 pt-20 md:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div>
          <div className="flex items-end justify-between gap-3"><h2 className="text-[20px] font-semibold tracking-tight">Beliebte Leistungen</h2><Link href="/leistungen" className="text-[13.5px] text-ink-2 hover:text-ink">Alle Leistungen →</Link></div>
          <p className="mt-1.5 text-[13.5px] text-ink-2">Ohne Anmeldung loslegen. Ein Konto brauchen Sie erst zum Abschicken.</p>
          <div className="mt-5 grid grid-cols-2 gap-2">
            {popular.map((t) => (
              <Link key={t.key} href={`/auftrag-erstellen?gewerk=${t.key}&quelle=kategorie`} className="group flex items-center justify-between rounded-md border border-border bg-surface px-4 py-3 text-sm font-medium shadow-xs transition-colors hover:border-border-strong">{t.name}<span className="text-ink-3 transition-transform group-hover:translate-x-0.5">→</span></Link>
            ))}
          </div>
        </div>
        <div>
          <div className="flex items-end justify-between gap-3"><h2 className="text-[20px] font-semibold tracking-tight">Aktuelle Ausschreibungen</h2><Link href="/auftraege" className="text-[13.5px] text-ink-2 hover:text-ink">Alle ansehen →</Link></div>
          <p className="mt-1.5 text-[13.5px] text-ink-2">Öffentlich ausgeschriebene Leistungen für Handwerksbetriebe.</p>
          <ul className="mt-5 divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface shadow-card">
            {latest.map(({ t, trade, city }) => (
              <li key={t.id}><Link href={`/auftraege/${t.id}`} className="flex items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-bg">
                <div className="min-w-0"><div className="truncate text-sm font-medium">{t.title}</div><div className="mt-0.5 text-[12.5px] text-ink-3">{trade} · {city}</div></div>
                {t.estimatedVolumeCents ? <span className="shrink-0 text-[13px] text-ink-2 tabular">ca. {formatEUR(t.estimatedVolumeCents, { compact: true })}</span> : null}
              </Link></li>
            ))}
            {!latest.length && <li className="px-5 py-8 text-center text-sm text-ink-3">Noch keine öffentlichen Ausschreibungen.</li>}
          </ul>
        </div>
      </section>

      {/* Zielgruppen */}
      <section className="mx-auto max-w-6xl px-4 pt-20 md:px-6">
        <h2 className="text-[26px] font-semibold tracking-tight">Für alle Beteiligten am Bau</h2>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {([
            [AudienceClient, "Für Auftraggeber", "Ausschreibungen für ein Gewerk oder ein ganzes Projekt, Vergabevermerk, unveränderbare Vertragsversionen, Rechnungsprüfung mit Vier-Augen-Prinzip und Baukostenprognose.", "/loesungen/auftraggeber"],
            [AudienceContractor, "Für Handwerksbetriebe", "Passende Aufträge finden, Angebote direkt im LV bepreisen und Abschlagsrechnungen aus Vertrag und Aufmaß erzeugen, auch für eigene Kunden.", "/loesungen/handwerker"],
            [AudiencePlanner, "Für Planungsbüros", "Architektur, Tragwerk, TGA, Energieberatung oder SiGeKo: Planungsleistungen nach Leistungsphasen anbieten oder ausschreiben.", "/leistungen"],
            [AudienceBank, "Für Banken", "Freigegebener Einblick in Baukosten, geprüfte Rechnungen, Nachträge und Baufortschritt. Mittelabrufe als Reporting-Paket in PDF und Excel.", "/loesungen/banken"],
          ] as const).map(([Icon, t, d, h]) => (
            <Link key={t} href={h} className="group flex flex-col rounded-lg border border-border bg-surface p-6 shadow-card transition-colors hover:border-border-strong">
              <Icon className="h-16 w-16" />
              <h3 className="mt-4 font-semibold">{t}</h3>
              <p className="mt-2 text-[13.5px] leading-relaxed text-ink-2">{d}</p>
              <span className="mt-auto inline-block pt-4 text-[13.5px] font-medium text-brand">Mehr erfahren <span className="inline-block transition-transform group-hover:translate-x-0.5">→</span></span>
            </Link>
          ))}
        </div>
      </section>

      {/* Abschluss */}
      <section className="mx-auto max-w-6xl px-4 pt-20 md:px-6">
        <div className="flex flex-col items-start justify-between gap-6 rounded-xl bg-ink px-8 py-10 text-white md:flex-row md:items-center md:px-12">
          <div><h2 className="text-[24px] font-semibold tracking-tight">Bereit für Ihr nächstes Vorhaben?</h2><p className="mt-1.5 text-[14.5px] text-white/70">In wenigen Minuten beschrieben. Anmelden müssen Sie sich erst am Ende.</p></div>
          <Link href="/auftrag-erstellen" className={buttonClass("secondary", "lg", "border-transparent")}>Auftrag kostenlos erstellen</Link>
        </div>
      </section>
    </div>
  );
}
