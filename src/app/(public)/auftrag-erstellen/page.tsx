import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { asc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSession } from "@/lib/session";
import { loadQuestionnaire } from "@/modules/questionnaire/repo";
import { findGuestDraft, GUEST_MAX_FILES, GUEST_MAX_TRADES, GUEST_STEPS, TIMINGS, type GuestData } from "@/modules/guest/service";
import { aiConfigured } from "@/modules/ai/provider";
import { GuestWizard } from "./GuestWizard";

export const metadata = { title: "Auftrag kostenlos erstellen" };
export const dynamic = "force-dynamic";

/**
 * Öffentlicher Auftragsassistent: Leistung, Fragen, Beschreibung, Termin und Ort ohne Konto.
 * Registrierung oder Anmeldung erst im letzten Schritt (wie bei Handwerkerportalen üblich).
 */
export default async function StartOrder({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  // Profi-Modus (LV-Import) braucht ein Konto und führt direkt in den Konto-Assistenten
  if (sp.modus === "professional") {
    if (await getSession()) redirect("/app/neu?modus=professional");
    redirect(`/registrieren?next=${encodeURIComponent("/app/neu?modus=professional")}`);
  }
  if (sp.gewerk || sp.text || sp.plz || sp.modus || sp.betrieb) {
    const qs = new URLSearchParams();
    if (sp.gewerk) qs.set("gewerk", sp.gewerk);
    if (sp.text) qs.set("text", sp.text);
    if (sp.plz) qs.set("plz", sp.plz);
    if (sp.betrieb) qs.set("betrieb", sp.betrieb);
    qs.set("quelle", sp.quelle ?? (sp.betrieb ? "betrieb" : sp.gewerk ? "startseite" : sp.text || sp.modus === "ai" ? "ki" : "direkt"));
    redirect(`/auftrag-erstellen/start?${qs}`);
  }
  const session = await getSession();
  const token = (await cookies()).get("bp_guest")?.value;
  const guest = await findGuestDraft(token);
  // Angemeldet und kein offener Gastentwurf: direkt in den Konto-Assistenten
  if (session && (!guest || guest.status !== "open")) redirect("/app/neu");

  const data = (guest?.status === "open" ? guest.data : {}) as GuestData;
  const cats = await db.select().from(schema.tradeCategories).orderBy(asc(schema.tradeCategories.sortOrder));
  const trades = (await db.select({ id: schema.trades.id, key: schema.trades.key, name: schema.trades.name, parentId: schema.trades.parentId, categoryId: schema.trades.categoryId, keywords: schema.trades.keywords, hasQuestionnaire: schema.trades.hasQuestionnaire })
    .from(schema.trades).where(eq(schema.trades.active, true)).orderBy(asc(schema.trades.sortOrder))).filter((t) => !t.key.startsWith("_"));
  const packages = (await db.select().from(schema.tradePackages).where(eq(schema.tradePackages.active, true)).orderBy(asc(schema.tradePackages.sortOrder)))
    .map((pk) => ({ key: pk.key, name: pk.name, description: pk.description ?? "", tradeIds: (pk.tradeIds as string[]).filter((id) => trades.some((t) => t.id === id)) }))
    .filter((pk) => pk.tradeIds.length > 1);
  const questionnaires = [];
  for (const tid of data.tradeIds ?? []) {
    const t = trades.find((x) => x.id === tid);
    if (!t) continue;
    const q = await loadQuestionnaire(tid);
    questionnaires.push({ tradeId: tid, tradeName: t.name, generic: q.generic, questions: q.questions });
  }
  let matching = 0;
  if (data.tradeIds?.length) {
    const rows = await db.selectDistinct({ o: schema.organizationTrades.organizationId }).from(schema.organizationTrades).where(inArray(schema.organizationTrades.tradeId, data.tradeIds));
    matching = rows.length;
  }
  const step = guest?.status === "open" && (GUEST_STEPS as readonly string[]).includes(guest.step) ? guest.step : "leistung";

  return (
    <GuestWizard
      initialStep={step as (typeof GUEST_STEPS)[number]}
      data={data}
      categories={cats.map((c) => ({ id: c.id, name: c.name }))}
      trades={trades}
      questionnaires={questionnaires}
      matching={matching}
      timings={TIMINGS}
      maxFiles={GUEST_MAX_FILES}
      maxTrades={GUEST_MAX_TRADES}
      packages={packages}
      aiReal={aiConfigured()}
      openAi={sp.ki === "1"}
      loggedInAs={session ? session.name : null}
      limitError={sp.fehler === "limit"}
      linkError={sp.fehler === "link"}
      fromAssistant={sp.aus === "assistent"}
    />
  );
}
