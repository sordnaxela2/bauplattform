import { notFound } from "next/navigation";
import { asc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser, requirePermission } from "@/lib/authz";
import { loadDraft, draftCompleteness, type DraftData } from "@/modules/tenders/service";
import { loadQuestionnaire } from "@/modules/questionnaire/repo";
import { boqEstimateCents } from "@/modules/boq/service";
import { AI_PROVIDER_LABEL } from "@/modules/ai/provider";
import { DOC_CATEGORIES, ACCEPTED_EXT } from "@/modules/documents/service";
import { sha256 } from "@/lib/hash";
import { Wizard } from "./Wizard";
import { AppError } from "@/lib/errors";

export const metadata = { title: "Ausschreibung erstellen" };

export default async function DraftPage({ params, searchParams }: { params: Promise<{ draftId: string }>; searchParams: Promise<{ schritt?: string; uebernommen?: string }> }) {
  const user = await requireUser();
  requirePermission(user, "tender.manage");
  const { draftId } = await params;
  const sp = await searchParams;
  const actor = { userId: user.id, orgId: user.org.id, role: user.role };
  let draft;
  try { draft = await loadDraft(actor, draftId); } catch (e) { if (e instanceof AppError) notFound(); throw e; }
  const data = draft.data as DraftData;

  const cats = await db.select().from(schema.tradeCategories).orderBy(asc(schema.tradeCategories.sortOrder));
  const trades = (await db.select({ id: schema.trades.id, key: schema.trades.key, name: schema.trades.name, parentId: schema.trades.parentId, categoryId: schema.trades.categoryId, keywords: schema.trades.keywords, hasQuestionnaire: schema.trades.hasQuestionnaire })
    .from(schema.trades).where(eq(schema.trades.active, true)).orderBy(asc(schema.trades.sortOrder))).filter((t) => !t.key.startsWith("_"));

  const questionnaires = [];
  for (const tid of data.tradeIds ?? []) {
    const t = trades.find((x) => x.id === tid);
    if (!t) continue;
    const q = await loadQuestionnaire(tid);
    questionnaires.push({ tradeId: tid, tradeName: t.name, generic: q.generic, questions: q.questions, ruleCount: q.rules.length });
  }
  const projects = await db.select({ id: schema.projects.id, name: schema.projects.name, city: schema.projects.city, postalCode: schema.projects.postalCode })
    .from(schema.projects).where(eq(schema.projects.organizationId, user.org.id)).orderBy(asc(schema.projects.name));
  const docs = await db.select({ id: schema.documents.id, name: schema.documents.name, category: schema.documents.category, sharedWithBidders: schema.documents.sharedWithBidders })
    .from(schema.documents).where(eq(schema.documents.draftId, draftId));

  let boq: { id: string; itemCount: number; sectionCount: number; estimateCents: number | null; preview: { ordinal: string; shortText: string; quantity: string; unit: string; quantitySource: string }[]; stale: boolean } | null = null;
  if (data.boqId) {
    const items = await db.select().from(schema.billOfQuantitiesItems).where(eq(schema.billOfQuantitiesItems.boqId, data.boqId)).orderBy(asc(schema.billOfQuantitiesItems.sortOrder));
    const sections = await db.select({ id: schema.billOfQuantitiesSections.id }).from(schema.billOfQuantitiesSections).where(eq(schema.billOfQuantitiesSections.boqId, data.boqId));
    boq = {
      id: data.boqId, itemCount: items.length, sectionCount: sections.length, estimateCents: boqEstimateCents(items),
      preview: items.slice(0, 40).map((i) => ({ ordinal: i.ordinal, shortText: i.shortText, quantity: i.quantity, unit: i.unit, quantitySource: i.quantitySource })),
      stale: !!data.boqGeneratedFor && data.boqGeneratedFor !== sha256(JSON.stringify(data.answers ?? {})),
    };
  }
  const completeness = await draftCompleteness(actor, draftId);
  const linkedProject = data.projectMode === "existing" && data.projectId ? projects.find((p) => p.id === data.projectId) : null;
  // Vorschau: Anzahl passender Betriebe im Netzwerk (Gewerk), ohne Namen
  let matchingContractors = 0;
  if (data.tradeIds?.length) {
    const rows = await db.selectDistinct({ o: schema.organizationTrades.organizationId }).from(schema.organizationTrades).where(inArray(schema.organizationTrades.tradeId, data.tradeIds));
    matchingContractors = rows.length;
  }

  return (
    <Wizard
      draft={{ id: draft.id, mode: draft.mode as "guided" | "professional" | "ai", status: draft.status, step: sp.schritt ?? draft.step, data }}
      categories={cats.map((c) => ({ id: c.id, name: c.name }))}
      trades={trades}
      questionnaires={questionnaires}
      projects={projects}
      docs={docs}
      docCategories={DOC_CATEGORIES}
      acceptedExt={ACCEPTED_EXT}
      boq={boq}
      completeness={completeness}
      linkedProjectName={linkedProject?.name ?? null}
      aiLabel={AI_PROVIDER_LABEL()}
      matchingContractors={matchingContractors}
      claimed={sp.uebernommen === "1"}
    />
  );
}
