import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq, inArray, sql } from "drizzle-orm";
import { Check } from "lucide-react";
import { db, schema } from "@/db";
import { loadQuestionnaire } from "@/modules/questionnaire/repo";
import { buttonClass } from "@/components/ui";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ gewerk: string }> }) {
  const { gewerk } = await params;
  const t = await db.query.trades.findFirst({ where: eq(schema.trades.key, gewerk) });
  return { title: t ? `${t.name}: Auftrag kostenlos erstellen` : "Leistung" };
}

/** Landingpage je Leistung: PLZ eingeben und direkt mit den Fragen zum Auftrag beginnen (ohne Anmeldung). */
export default async function ServicePage({ params }: { params: Promise<{ gewerk: string }> }) {
  const { gewerk } = await params;
  const t = await db.query.trades.findFirst({ where: and(eq(schema.trades.key, gewerk), eq(schema.trades.active, true)) });
  if (!t || t.key.startsWith("_")) notFound();
  const cat = await db.query.tradeCategories.findFirst({ where: eq(schema.tradeCategories.id, t.categoryId) });
  const qn = await loadQuestionnaire(t.id);
  const [{ n }] = await db.select({ n: sql<number>`count(distinct ${schema.organizationTrades.organizationId})::int` }).from(schema.organizationTrades).where(eq(schema.organizationTrades.tradeId, t.id));
  const related = await db.select({ key: schema.trades.key, name: schema.trades.name }).from(schema.trades)
    .where(and(eq(schema.trades.categoryId, t.categoryId), eq(schema.trades.active, true), sql`${schema.trades.id} <> ${t.id}`, sql`${schema.trades.key} not like '\\_%'`)).limit(8);
  const open = await db.select({ c: sql<number>`count(*)::int` }).from(schema.tenders).where(and(eq(schema.tenders.tradeId, t.id), inArray(schema.tenders.status, ["published"])));
  return (
    <div>
      <section className="border-b border-border bg-surface">
        <div className="mx-auto max-w-4xl px-4 py-12 md:py-16">
          <nav className="text-xs text-ink-3"><Link href="/leistungen" className="hover:text-brand">Leistungen</Link> / {cat?.name}</nav>
          <h1 className="mt-2 text-2xl font-semibold md:text-3xl">{t.name}: Auftrag kostenlos erstellen</h1>
          <p className="mt-3 max-w-2xl text-[15px] text-ink-2">{t.description ?? `Beschreiben Sie Ihren Auftrag für ${t.name} in wenigen Schritten und erhalten Sie Angebote von Betrieben aus Ihrer Region.`}</p>
          <form action="/auftrag-erstellen/start" method="get" className="mt-6 flex max-w-lg flex-col gap-2 sm:flex-row">
            <input type="hidden" name="gewerk" value={t.key} />
            <input type="hidden" name="quelle" value="gewerk" />
            <label className="sr-only" htmlFor="plz">Postleitzahl</label>
            <input id="plz" name="plz" inputMode="numeric" pattern="\d{5}" maxLength={5} placeholder="Ihre PLZ" className="h-11 rounded-md border border-border-strong bg-surface px-3 text-[15px] outline-none focus:border-brand sm:w-36" />
            <button type="submit" className={buttonClass("primary", "lg", "sm:flex-1")}>Jetzt Auftrag beschreiben</button>
          </form>
          <p className="mt-2 text-xs text-ink-3">Kostenlos und unverbindlich. Ein Konto brauchen Sie erst zum Abschicken.</p>
        </div>
      </section>
      <section className="mx-auto grid max-w-4xl gap-8 px-4 py-12 md:grid-cols-2">
        <div>
          <h2 className="font-semibold">Das fragen wir Sie</h2>
          <ul className="mt-3 space-y-1.5 text-sm text-ink-2">
            {qn.questions.slice(0, 8).map((q) => <li key={q.id} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-ok" />{q.label}</li>)}
          </ul>
          {qn.generic && <p className="mt-2 text-xs text-ink-3">Für diese Leistung nutzen wir einen allgemeinen Fragenkatalog.</p>}
        </div>
        <div>
          <h2 className="font-semibold">So geht es weiter</h2>
          <ol className="mt-3 space-y-2 text-sm text-ink-2">
            <li><b className="text-ink">1.</b> Leistung, Details, Fotos, Termin und Ort angeben</li>
            <li><b className="text-ink">2.</b> Konto anlegen und Auftrag einstellen</li>
            <li><b className="text-ink">3.</b> Angebote vergleichen und den passenden Betrieb beauftragen</li>
          </ol>
          <p className="mt-4 text-xs text-ink-3">{n} Betrieb{n === 1 ? "" : "e"} für {t.name} auf der Plattform · {open[0].c} offene Ausschreibung{open[0].c === 1 ? "" : "en"}</p>
        </div>
      </section>
      {related.length > 0 && (
        <section className="mx-auto max-w-4xl px-4 pb-4">
          <h2 className="text-sm font-semibold">Verwandte Leistungen</h2>
          <div className="mt-2 flex flex-wrap gap-2">{related.map((r) => <Link key={r.key} href={`/leistungen/${r.key}`} className="rounded-full border border-border px-3 py-1 text-sm hover:border-brand">{r.name}</Link>)}</div>
        </section>
      )}
    </div>
  );
}
