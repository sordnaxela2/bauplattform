import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/authz";
import { getOrCreateBid } from "@/modules/bids/service";
import { canViewTenderDetails } from "@/modules/tenders/access";
import { AppError } from "@/lib/errors";
import { Alert, DemoBadge, KeyValue, PageHeader, Panel } from "@/components/ui";
import { StatusBadge } from "@/components/status";
import { formatDate } from "@/lib/utils";
import { CONTRACT_TYPES } from "@/lib/labels";
import { BidEditor } from "./BidEditor";

export const metadata = { title: "Angebot" };

export default async function BidPage({ params }: { params: Promise<{ tenderId: string }> }) {
  const u = await requireUser();
  const { tenderId } = await params;
  const tender = await db.query.tenders.findFirst({ where: eq(schema.tenders.id, tenderId) });
  if (!tender || !(await canViewTenderDetails(u.org.id, tender))) notFound();
  let bid, error: string | null = null;
  try { bid = await getOrCreateBid({ userId: u.id, orgId: u.org.id, role: u.role }, tenderId); } catch (e) { if (e instanceof AppError) error = e.message; else throw e; }
  const header = <PageHeader title={`Angebot: ${tender.title}`} subtitle={`${tender.number} · Frist ${formatDate(tender.bidDeadline)}`} breadcrumb={[{ href: "/app/angebote", label: "Meine Angebote" }, { href: `/auftraege/${tender.id}`, label: "Ausschreibung" }]} badges={<>{bid && <StatusBadge status={bid.status} />}{tender.isDemo && <DemoBadge />}</>} />;
  if (!bid) return <div>{header}<Alert tone="warn">{error}</Alert></div>;
  const boq = await db.query.billOfQuantities.findFirst({ where: eq(schema.billOfQuantities.tenderId, tenderId) });
  const items = boq ? await db.select().from(schema.billOfQuantitiesItems).where(eq(schema.billOfQuantitiesItems.boqId, boq.id)).orderBy(asc(schema.billOfQuantitiesItems.sortOrder)) : [];
  const sections = boq ? await db.select().from(schema.billOfQuantitiesSections).where(eq(schema.billOfQuantitiesSections.boqId, boq.id)).orderBy(asc(schema.billOfQuantitiesSections.sortOrder)) : [];
  const prices = await db.select().from(schema.bidItems).where(eq(schema.bidItems.bidId, bid.id));
  const contract = bid.status === "awarded" ? await db.query.contracts.findFirst({ where: and(eq(schema.contracts.bidId, bid.id)) }) : null;
  const editable = tender.status === "published" && (bid.status === "draft" || bid.status === "submitted" || bid.status === "withdrawn") && !(tender.bidDeadline && tender.bidDeadline < new Date());
  return (
    <div className="space-y-6">
      {header}
      {bid.status === "awarded" && <Alert tone="ok" title="Zuschlag erhalten">Sie haben den Auftrag erhalten. {contract && <Link href={`/app/auftraege/${contract.id}`} className="underline">Zum Auftrag {contract.number}</Link>}</Alert>}
      {bid.status === "rejected" && <Alert tone="bad" title="Absage">Der Auftrag wurde an einen anderen Anbieter vergeben.</Alert>}
      {bid.status === "submitted" && editable && <Alert tone="info">Ihr Angebot ist abgegeben (Version {bid.version}). Bis zum Fristende können Sie es ändern und erneut abgeben oder zurückziehen.</Alert>}
      {!editable && bid.status === "draft" && <Alert tone="warn">Die Angebotsphase ist beendet. Das Angebot kann nicht mehr abgegeben werden.</Alert>}
      <Panel title="Bedingungen des Auftraggebers">
        <KeyValue items={[["Vertrag", `${CONTRACT_TYPES[tender.contractType]}, ${tender.contractBasis ?? "–"}`], ["Ausführung", `${formatDate(tender.executionStart)} – ${formatDate(tender.executionEnd)}`], ["Zahlungsziel", `${tender.paymentTermsDays ?? 30} Tage`], ["Sicherheitseinbehalt", tender.retentionBp ? `${tender.retentionBp / 100} %` : "keiner"], ["Gewährleistung", tender.warrantyMonths ? `${tender.warrantyMonths} Monate` : "–"], ["Material", tender.materialIncluded ? "Lieferung und Montage" : "beigestellt"]]} />
      </Panel>
      <BidEditor bid={{ id: bid.id, status: bid.status, version: bid.version, discountBp: bid.discountBp, cashDiscountBp: bid.cashDiscountBp, cashDiscountDays: bid.cashDiscountDays, validUntil: bid.validUntil, executionStart: bid.executionStart, executionEnd: bid.executionEnd, notes: bid.notes, deviations: bid.deviations }}
        editable={editable} boqId={boq?.id ?? null}
        sections={sections.map((s) => ({ id: s.id, ordinal: s.ordinal, title: s.title }))}
        items={items.map((i) => ({ id: i.id, sectionId: i.sectionId, ordinal: i.ordinal, shortText: i.shortText, longText: i.longText, quantity: i.quantity, unit: i.unit, itemType: i.itemType, quantitySource: i.quantitySource }))}
        prices={Object.fromEntries(prices.map((p) => [p.boqItemId, p.unitPriceCents]))} />
    </div>
  );
}
