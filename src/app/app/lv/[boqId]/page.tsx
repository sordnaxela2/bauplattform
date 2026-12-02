import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/authz";
import { loadBoq, assertBoqEditable, boqEstimateCents } from "@/modules/boq/service";
import { AppError } from "@/lib/errors";
import { PageHeader, Badge } from "@/components/ui";
import { BoqEditor } from "./BoqEditor";

export const metadata = { title: "Leistungsverzeichnis" };

export default async function BoqPage({ params, searchParams }: { params: Promise<{ boqId: string }>; searchParams: Promise<{ zurueck?: string }> }) {
  const user = await requireUser();
  const { boqId } = await params;
  const sp = await searchParams;
  let data;
  try { data = await loadBoq(boqId); } catch (e) { if (e instanceof AppError) notFound(); throw e; }
  if (data.boq.organizationId !== user.org.id) notFound();
  let editable = true, reason: string | null = null;
  try { await assertBoqEditable(boqId, user.org.id); } catch (e) { editable = false; reason = e instanceof AppError ? e.message : null; }
  const tender = data.boq.tenderId ? await db.query.tenders.findFirst({ where: eq(schema.tenders.id, data.boq.tenderId) }) : null;
  const back = sp.zurueck && /^\/app\/[\w\-/?=&]*$/.test(sp.zurueck) ? sp.zurueck : tender ? `/app/ausschreibungen/${tender.id}` : data.boq.draftId ? `/app/neu/${data.boq.draftId}?schritt=boq` : "/app";
  const est = boqEstimateCents(data.items);
  return (
    <div>
      <PageHeader title={data.boq.title} subtitle={`${data.items.length} Positionen · ${data.sections.length} Titel · Version ${data.boq.version}`}
        breadcrumb={[{ href: back, label: tender ? "Ausschreibung" : "Zurück zum Entwurf" }]}
        badges={!editable ? <Badge tone="warn">schreibgeschützt</Badge> : undefined} />
      <BoqEditor boqId={boqId} editable={editable} readOnlyReason={reason} sections={data.sections.map((s) => ({ id: s.id, ordinal: s.ordinal, title: s.title }))}
        items={data.items.map((i) => ({ id: i.id, sectionId: i.sectionId, ordinal: i.ordinal, shortText: i.shortText, longText: i.longText, quantity: i.quantity, unit: i.unit, estUnitPriceCents: i.estUnitPriceCents, itemType: i.itemType, quantitySource: i.quantitySource, materialRequirements: i.materialRequirements, comment: i.comment }))}
        estimateCents={est} />
    </div>
  );
}
