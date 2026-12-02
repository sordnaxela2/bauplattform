import Link from "next/link";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { buttonClass } from "@/components/ui";
import { formatEUR } from "@/lib/money";
import { TradeSearch } from "@/components/TradeSearch";
import { BRAND } from "@/lib/brand";
import { HeroIllustration, AudienceClient, AudienceContractor, AudiencePlanner, AudienceBank } from "@/components/illustrations";
import { Photo } from "@/components/Photo";

export const dynamic = "force-dynamic";

export default async function Home() {
  const trades = await db.select({ id: schema.trades.id, key: schema.trades.key, name: schema.trades.name, keywords: schema.trades.keywords, parentId: schema.trades.parentId }).from(schema.trades).where(eq(schema.trades.active, true));
  const latest = await db.select({ t: schema.tenders, trade: schema.trades.name, city: schema.projects.city }).from(schema.tenders)
    .innerJoin(schema.trades, eq(schema.trades.id, schema.tenders.tradeId)).innerJoin(schema.projects, eq(schema.projects.id, schema.tenders.projectId))
    .where(and(eq(schema.tenders.status, "published"), inArray(schema.tenders.visibility, ["public", "mixed"]))).orderBy(desc(schema.tenders.publishedAt)).limit(5);
  const [stats] = await db.select({ contractors: sql<number>`(select count(*) from organizations where kind in ('contractor','both'))`, tenders: sql<number>`(select count(*) from tenders where status='published')` }).from(sql`(select 1) x`);

  const popular = (await db.select({ key: schema.trades.key, name: schema.trades.name }).from(schema.trades)
    .where(and(eq(schema.trades.active, true), eq(schema.trades.hasQuestionnaire, true))).orderBy(schema.trades.sortOrder)).filter((t) => !t.key.startsWith("_")).slice(0, 8);

  const steps = [
    ["Vorhaben beschreiben", "Verständliche Fragen je Gewerk, jederzeit „Noch nicht bekannt“. Mehrere Gewerke lassen sich zu einem Paket bündeln. Profis importieren ihr LV."],
    ["Leistungsverzeichnis prüfen", "Aus den Antworten entstehen Positionen mit Mengen und Einheiten. Geschätztes ist markiert und bleibt änderbar."],
    ["Angebote vergleichen", "Der Preisspiegel zeigt fehlende Positionen, Ausreißer und die Abweichung zum Budget, Position für Position."],
    ["Abwickeln und steuern", "Nachträge, Abschlagsrechnungen mit Vier-Augen-Prüfung, Baukostenprognose und Bankreport aus denselben Daten."],
  ];
  const audiences = [
    { photo: "bauherr", Icon: AudienceClient, title: "Bauherren und Bauträger", text: "Ein Gewerk oder ein ganzes Paket ausschreiben, Angebote vergleichen, Verträge unveränderbar festhalten und Rechnungen prüfen.", href: "/loesungen/auftraggeber" },
    { photo: "handwerk", Icon: AudienceContractor, title: "Handwerksbetriebe", text: "Passende Aufträge in der Region finden, direkt im LV bepreisen und Abschlagsrechnungen aus Vertrag und Aufmaß erzeugen.", href: "/loesungen/handwerker" },
    { photo: "planung", Icon: AudiencePlanner, title: "Planungsbüros", text: "Architektur, Tragwerk, TGA, Energieberatung oder SiGeKo nach Leistungsphasen anbieten, ausschreiben und abrechnen.", href: "/loesungen/architekten" },
    { photo: "bank", Icon: AudienceBank, title: "Banken", text: "Freigegebener Einblick in Baukosten, geprüfte Rechnungen und Baufortschritt. Mittelabrufe als Paket in PDF und Excel.", href: "/loesungen/banken" },
  ];

  return (
    <div>
      {/* Hero */}
      <section className="border-b border-border">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-14 pt-10 md:px-6 md:pb-20 md:pt-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.95fr)]">
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-ink-3">Ausschreibung · Vergabe · Abrechnung</p>
            <h1 className="mt-4 text-[40px] font-bold leading-[1.02] md:text-[60px]">Bauaufträge vergeben, ohne den Überblick zu verlieren.</h1>
            <p className="mt-5 max-w-lg text-[16.5px] leading-relaxed text-ink-2">Vorhaben beschreiben, Gewerke zu Paketen bündeln, Angebote Position für Position vergleichen. Danach laufen Nachträge, Rechnungen und Baukosten am selben Ort weiter.</p>
            <div className="mt-7 max-w-xl"><TradeSearch trades={trades} /></div>
            <div className="mt-3 flex max-w-xl flex-wrap gap-x-4 gap-y-1.5 text-[13px] text-ink-2">
              <span className="text-ink-3">Häufig:</span>
              {popular.slice(0, 5).map((t) => <Link key={t.key} href={`/auftrag-erstellen?gewerk=${t.key}&quelle=kategorie`} className="underline decoration-border-strong underline-offset-4 hover:text-ink hover:decoration-ink">{t.name}</Link>)}
            </div>
            <div className="mt-8 flex flex-wrap gap-2">
              <Link href="/auftrag-erstellen" className={buttonClass("primary", "lg")}>Auftrag kostenlos erstellen</Link>
              <Link href="/auftrag-erstellen?modus=ai" className={buttonClass("secondary", "lg")}>Mit KI beschreiben</Link>
            </div>
            <p className="mt-4 text-[13px] text-ink-3">Kostenlos und unverbindlich. Ein Konto brauchen Sie erst zum Abschicken. <Link href="/auftrag-erstellen?modus=professional" className="text-ink-2 underline underline-offset-4 hover:text-ink">LV importieren</Link></p>
          </div>
          <div className="relative">
            <Photo name="hero" alt="Rohbau eines Mehrfamilienhauses mit Kran, Bauleiter mit Tablet" priority className="aspect-[4/5] w-full rounded-lg sm:aspect-[5/4] lg:aspect-[4/5]" fallback={<div className="rounded-lg bg-surface p-6"><HeroIllustration className="w-full" /></div>} />
            {/* Echte Produktansicht als Einblendung */}
            <div className="absolute -bottom-6 left-4 right-4 hidden rounded-md border border-border bg-surface p-4 shadow-pop sm:block md:-left-8 md:right-auto md:w-[330px]">
              <div className="flex items-center justify-between text-[12px] text-ink-3"><span className="font-medium text-ink">Preisspiegel · Trockenbau</span><span>Beispiel</span></div>
              <table className="mt-3 w-full text-[12.5px]">
                <tbody className="tabular">
                  {[["Betrieb A", "48.920 €", "−6 %", true], ["Betrieb B", "51.300 €", "−1 %", false], ["Betrieb C", "57.840 €", "+11 %", false]].map(([n, v, d, best]) => (
                    <tr key={n as string} className="border-t border-border first:border-0"><td className="py-1.5">{n}{best ? <span className="ml-2 rounded-sm bg-ok-soft px-1.5 py-px text-[11px] font-medium text-ok">günstigstes</span> : null}</td><td className="py-1.5 text-right font-medium">{v}</td><td className={`py-1.5 pl-3 text-right ${String(d).startsWith("+") ? "text-bad" : "text-ink-3"}`}>{d}</td></tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-2 text-[11.5px] text-ink-3">Abweichung zum Budget von 52.000 €</div>
            </div>
          </div>
        </div>
      </section>

      {/* Kennzahlen */}
      <section className="border-b border-border">
        <dl className="mx-auto grid max-w-6xl grid-cols-2 px-4 md:grid-cols-4 md:px-6">
          {[[String(stats.tenders), "offene Ausschreibungen"], [String(stats.contractors), "Betriebe auf der Plattform"], ["50+", "Gewerke und Planungsleistungen"], ["0 €", "in der Testphase"]].map(([v, l], i) => (
            <div key={l} className={`py-7 ${i % 2 ? "pl-6" : "pr-6"} md:px-6 md:first:pl-0 ${i ? "md:border-l md:border-border" : ""}`}><dt className="sr-only">{l}</dt><dd className="font-display text-[34px] font-bold leading-none tabular">{v}</dd><div className="mt-2 text-[13px] text-ink-2">{l}</div></div>
          ))}
        </dl>
      </section>

      {/* So funktioniert es */}
      <section className="mx-auto grid max-w-6xl gap-10 px-4 pt-20 md:px-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <div className="lg:sticky lg:top-24 lg:self-start">
          <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-ink-3">Ablauf</p>
          <h2 className="mt-3 text-[32px] font-bold leading-tight md:text-[40px]">Vom Vorhaben zum geprüften Auftrag.</h2>
          <p className="mt-4 max-w-md text-[15px] text-ink-2">Strukturierte Fragen statt leerer Formulare. Aus Ihren Antworten entsteht ein Leistungsverzeichnis, das Betriebe direkt bepreisen.</p>
          <Link href="/auftrag-erstellen" className={buttonClass("secondary", "md", "mt-6")}>Jetzt ausprobieren</Link>
        </div>
        <ol className="border-t border-ink">
          {steps.map(([t, d], i) => (
            <li key={t} className="grid grid-cols-[56px_1fr] gap-2 border-b border-border py-6 md:grid-cols-[80px_1fr]">
              <span className="font-display text-[28px] font-bold leading-none text-brand tabular">0{i + 1}</span>
              <div><h3 className="text-[17px] font-semibold">{t}</h3><p className="mt-1.5 max-w-lg text-[14px] leading-relaxed text-ink-2">{d}</p></div>
            </li>
          ))}
        </ol>
      </section>

      {/* Produktansicht: Leistungsverzeichnis */}
      <section className="mx-auto max-w-6xl px-4 pt-16 md:px-6">
        <div className="overflow-hidden rounded-lg border border-border bg-surface shadow-card">
          <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3 text-[12.5px]"><span className="font-medium">Leistungsverzeichnis · Trockenbau Büroetage</span><span className="text-ink-3">Beispielansicht</span></div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-[13px]">
              <thead><tr className="text-left text-[12px] text-ink-3"><th className="px-5 py-2.5 font-medium">Pos.</th><th className="py-2.5 font-medium">Leistung</th><th className="py-2.5 text-right font-medium">Menge</th><th className="py-2.5 pl-4 font-medium">Einheit</th><th className="px-5 py-2.5 text-right font-medium">Herkunft</th></tr></thead>
              <tbody className="tabular">
                {[["01.010", "Ständerwand CW 75, beidseitig einfach beplankt", "184,000", "m²", "aus Antworten"], ["01.020", "Zulage Feuchtraumplatte GKBI", "36,000", "m²", "aus Antworten"], ["01.030", "Türöffnung herstellen, Aussteifung UA-Profil", "12,000", "Stk", "aus Antworten"], ["01.040", "Abhangdecke GK, Unterkonstruktion CD 60/27", "420,000", "m²", "geschätzt"], ["01.050", "Revisionsöffnung 30 × 30 cm", "8,000", "Stk", "geschätzt"]].map(([n, t, q, u, o]) => (
                  <tr key={n} className="border-t border-border"><td className="px-5 py-2.5 text-ink-3">{n}</td><td className="py-2.5">{t}</td><td className="py-2.5 text-right">{q}</td><td className="py-2.5 pl-4 text-ink-2">{u}</td><td className="px-5 py-2.5 text-right">{o === "geschätzt" ? <span className="rounded-sm bg-warn-soft px-1.5 py-0.5 text-[11.5px] text-warn">geschätzt</span> : <span className="text-[12px] text-ink-3">{o}</span>}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Beliebte Leistungen und aktuelle Ausschreibungen */}
      <section className="mx-auto grid max-w-6xl gap-12 px-4 pt-20 md:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div>
          <div className="flex items-end justify-between gap-3 border-b border-ink pb-3"><h2 className="text-[24px] font-bold">Beliebte Leistungen</h2><Link href="/leistungen" className="text-[13.5px] text-ink-2 hover:text-ink">Alle Leistungen →</Link></div>
          <ul className="divide-y divide-border">
            {popular.map((t) => (
              <li key={t.key}><Link href={`/auftrag-erstellen?gewerk=${t.key}&quelle=kategorie`} className="group flex items-center justify-between py-3 text-[14.5px] hover:text-brand">{t.name}<span className="text-ink-3 transition-transform group-hover:translate-x-0.5 group-hover:text-brand">→</span></Link></li>
            ))}
          </ul>
        </div>
        <div>
          <div className="flex items-end justify-between gap-3 border-b border-ink pb-3"><h2 className="text-[24px] font-bold">Aktuelle Ausschreibungen</h2><Link href="/auftraege" className="text-[13.5px] text-ink-2 hover:text-ink">Alle ansehen →</Link></div>
          <ul className="divide-y divide-border">
            {latest.map(({ t, trade, city }) => (
              <li key={t.id}><Link href={`/auftraege/${t.id}`} className="flex items-center justify-between gap-4 py-3.5 hover:text-brand">
                <div className="min-w-0"><div className="truncate text-[14.5px] font-medium">{t.title}</div><div className="mt-0.5 text-[12.5px] text-ink-3">{trade} · {city}</div></div>
                {t.estimatedVolumeCents ? <span className="shrink-0 text-[13px] text-ink-2 tabular">ca. {formatEUR(t.estimatedVolumeCents, { compact: true })}</span> : null}
              </Link></li>
            ))}
            {!latest.length && <li className="py-8 text-center text-sm text-ink-3">Noch keine öffentlichen Ausschreibungen.</li>}
          </ul>
        </div>
      </section>

      {/* Zielgruppen mit Fotos */}
      <section className="mx-auto max-w-6xl px-4 pt-24 md:px-6">
        <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-ink-3">Für wen</p>
        <h2 className="mt-3 max-w-2xl text-[32px] font-bold leading-tight md:text-[40px]">Alle am Bau arbeiten mit denselben Zahlen.</h2>
        <div className="mt-10 grid gap-x-6 gap-y-12 sm:grid-cols-2">
          {audiences.map(({ photo, Icon, title, text, href }) => (
            <Link key={title} href={href} className="group block">
              <div className="overflow-hidden rounded-lg">
                <Photo name={photo} alt={title} className="aspect-[3/2] w-full transition-transform duration-500 group-hover:scale-[1.02]" fallback={<div className="grid aspect-[3/2] w-full place-items-center rounded-lg bg-surface"><Icon className="h-28 w-28" /></div>} />
              </div>
              <h3 className="mt-4 text-[19px] font-semibold">{title}</h3>
              <p className="mt-1.5 max-w-md text-[14px] leading-relaxed text-ink-2">{text}</p>
              <span className="mt-3 inline-block text-[13.5px] font-medium text-ink underline decoration-border-strong underline-offset-4 group-hover:decoration-ink">Mehr erfahren</span>
            </Link>
          ))}
        </div>
      </section>

      {/* Abschluss */}
      <section className="mx-auto max-w-6xl px-4 pt-24 md:px-6">
        <div className="relative overflow-hidden rounded-lg bg-ink text-white">
          <Photo name="abschluss" alt="" className="absolute inset-0 h-full w-full" />
          <div aria-hidden className="absolute inset-0 bg-[linear-gradient(90deg,rgb(23_23_26/0.85),rgb(23_23_26/0.35))]" />
          <div className="relative flex flex-col items-start justify-between gap-6 px-8 py-14 md:flex-row md:items-end md:px-12 md:py-20">
            <div><h2 className="max-w-xl text-[30px] font-bold leading-tight md:text-[40px]">Bereit für Ihr nächstes Vorhaben?</h2><p className="mt-3 text-[15px] text-white/75">In wenigen Minuten beschrieben. Anmelden müssen Sie sich erst am Ende.</p></div>
            <Link href="/auftrag-erstellen" className={buttonClass("secondary", "lg", "border-transparent")}>Auftrag kostenlos erstellen</Link>
          </div>
        </div>
      </section>
    </div>
  );
}
