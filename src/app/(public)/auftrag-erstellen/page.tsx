import { redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { PROJECT_KINDS, PROPERTY_TYPES } from "@/lib/labels";
import { QuickOrder } from "./QuickOrder";
import { aiConfigured } from "@/modules/ai/provider";

export const metadata = { title: "Auftrag erstellen" };
export const dynamic = "force-dynamic";

/**
 * Öffentlicher Einstieg in die Auftragserstellung: Leistung wählen und alle Fragen beantworten,
 * Registrierung bzw. Anmeldung erst ganz am Ende (Muster der großen Handwerkerportale).
 * Profi-Modus (LV-Import) benötigt weiterhin einen Zugang und führt direkt in den Wizard.
 */
export default async function StartOrder({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const s = await getSession();
  const qs = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && k !== "betrieb") as [string, string][]).toString();
  const wizardTarget = `/app/neu${qs ? `?${qs}` : ""}`;
  if (sp.modus === "professional") {
    if (s) redirect(wizardTarget);
    redirect(`/registrieren?next=${encodeURIComponent(wizardTarget)}`);
  }
  // Angemeldete Auftraggeber nutzen den vollständigen Wizard – außer bei einer Direktanfrage an einen Betrieb
  if (s && !sp.betrieb) redirect(wizardTarget);

  const cats = await db.select().from(schema.tradeCategories).orderBy(asc(schema.tradeCategories.sortOrder));
  const trades = (await db.select({ id: schema.trades.id, key: schema.trades.key, name: schema.trades.name, parentId: schema.trades.parentId, categoryId: schema.trades.categoryId, keywords: schema.trades.keywords, hasQuestionnaire: schema.trades.hasQuestionnaire })
    .from(schema.trades).where(eq(schema.trades.active, true)).orderBy(asc(schema.trades.sortOrder))).filter((t) => !t.key.startsWith("_"));

  let direct: { slug: string; name: string; city: string | null; tradeIds: string[] } | null = null;
  if (sp.betrieb) {
    const o = await db.query.organizations.findFirst({ where: eq(schema.organizations.slug, sp.betrieb) });
    if (o && (o.kind === "contractor" || o.kind === "both")) {
      const ot = await db.select({ t: schema.organizationTrades.tradeId }).from(schema.organizationTrades).where(eq(schema.organizationTrades.organizationId, o.id));
      direct = { slug: o.slug, name: o.name, city: o.city, tradeIds: ot.map((x) => x.t) };
    }
  }
  const sessionInfo = s ? { name: s.name, org: s.org.name, canOrder: can(s.role, "tender.manage") && s.org.kind !== "contractor" && s.org.kind !== "bank" } : null;

  return (
    <QuickOrder
      categories={cats.map((c) => ({ id: c.id, name: c.name }))}
      trades={trades}
      projectKinds={PROJECT_KINDS}
      propertyTypes={PROPERTY_TYPES}
      initialTradeKey={sp.gewerk ?? null}
      initialText={sp.modus === "ai" ? sp.text ?? "" : ""}
      direct={direct}
      session={sessionInfo}
      aiEnabled={aiConfigured()}
    />
  );
}
