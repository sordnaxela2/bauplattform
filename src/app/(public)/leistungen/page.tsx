import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";

export const metadata = { title: "Leistungen – Auftrag kostenlos erstellen" };
export const dynamic = "force-dynamic";

/** Alle Leistungen nach Kategorie: Einstieg in den Auftragsassistenten ohne Anmeldung. */
export default async function Services() {
  const cats = await db.select().from(schema.tradeCategories).orderBy(asc(schema.tradeCategories.sortOrder));
  const trades = (await db.select().from(schema.trades).where(eq(schema.trades.active, true)).orderBy(asc(schema.trades.sortOrder))).filter((t) => !t.key.startsWith("_"));
  return (
    <div className="mx-auto max-w-6xl px-4 py-12">
      <h1 className="text-2xl font-semibold">Welche Leistung brauchen Sie?</h1>
      <p className="mt-2 max-w-2xl text-sm text-ink-2">Wählen Sie eine Leistung und beschreiben Sie Ihren Auftrag in wenigen Schritten. Ein Konto brauchen Sie erst zum Abschicken.</p>
      <div className="mt-8 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
        {cats.map((c) => {
          const list = trades.filter((t) => t.categoryId === c.id);
          if (!list.length) return null;
          return (
            <section key={c.id}>
              <h2 className="border-b border-border pb-2 text-sm font-semibold">{c.name}</h2>
              <ul className="mt-2 space-y-1 text-sm">
                {list.map((t) => <li key={t.id}><Link href={`/leistungen/${t.key}`} className="text-ink-2 hover:text-brand">{t.name}</Link></li>)}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
