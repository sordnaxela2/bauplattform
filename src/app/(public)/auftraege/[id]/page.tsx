import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSession } from "@/lib/session";
import { canViewTenderDetails } from "@/modules/tenders/access";
import { Alert, Badge, DemoBadge, KeyValue, Panel, buttonClass } from "@/components/ui";
import { formatEUR, formatQty } from "@/lib/money";
import { formatDate, daysUntil } from "@/lib/utils";
import { CONTRACT_TYPES, PROJECT_KINDS, PROPERTY_TYPES, label } from "@/lib/labels";
import { BookmarkButton, QuestionForm } from "./client";

export const dynamic = "force-dynamic";

export default async function TenderPublic({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await getSession();
  const tender = await db.query.tenders.findFirst({ where: eq(schema.tenders.id, id) });
  if (!tender) notFound();
  const isPublic = tender.status !== "draft" && (tender.visibility === "public" || tender.visibility === "mixed");
  const canSee = s ? await canViewTenderDetails(s.org.id, tender) : false;
  if (!isPublic && !canSee) notFound();
  const [project, trade, client] = await Promise.all([
    db.query.projects.findFirst({ where: eq(schema.projects.id, tender.projectId) }),
    db.query.trades.findFirst({ where: eq(schema.trades.id, tender.tradeId) }),
    db.query.organizations.findFirst({ where: eq(schema.organizations.id, tender.organizationId) }),
  ]);
  const boq = await db.query.billOfQuantities.findFirst({ where: eq(schema.billOfQuantities.tenderId, id) });
  const sections = boq ? await db.select().from(schema.billOfQuantitiesSections).where(eq(schema.billOfQuantitiesSections.boqId, boq.id)).orderBy(asc(schema.billOfQuantitiesSections.sortOrder)) : [];
  const items = boq && canSee ? await db.select().from(schema.billOfQuantitiesItems).where(eq(schema.billOfQuantitiesItems.boqId, boq.id)).orderBy(asc(schema.billOfQuantitiesItems.sortOrder)) : [];
  const [{ n }] = boq ? await db.select({ n: sql<number>`count(*)` }).from(schema.billOfQuantitiesItems).where(eq(schema.billOfQuantitiesItems.boqId, boq.id)) : [{ n: 0 }];
  const docs = await db.select().from(schema.documents).where(and(eq(schema.documents.tenderId, id), eq(schema.documents.sharedWithBidders, true)));
  const qa = await db.select().from(schema.tenderQuestions).where(and(eq(schema.tenderQuestions.tenderId, id), eq(schema.tenderQuestions.isPublic, true))).orderBy(asc(schema.tenderQuestions.createdAt));
  const bookmarked = s ? !!(await db.query.tenderBookmarks.findFirst({ where: and(eq(schema.tenderBookmarks.userId, s.id), eq(schema.tenderBookmarks.tenderId, id)) })) : false;
  const isOwner = s?.org.id === tender.organizationId;
  const isContractor = s && (s.org.kind === "contractor" || s.org.kind === "both");
  const d = daysUntil(tender.bidDeadline);
  const open = tender.status === "published" && (d == null || d >= 0);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <nav className="mb-3 text-xs text-ink-3"><Link href="/auftraege">Bauaufträge</Link> / {trade?.name}</nav>
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-6">
          <div>
            <div className="flex flex-wrap gap-2"><Badge tone="brand">{trade?.name}</Badge>{tender.isDemo && <DemoBadge />}{!open && <Badge tone="bad">Angebotsphase beendet</Badge>}</div>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight">{tender.title}</h1>
            <p className="mt-1 text-sm text-ink-2">{tender.showExactAddress && canSee ? `${project?.street ?? ""}, ` : ""}{project?.postalCode.slice(0, tender.showExactAddress && canSee ? 5 : 2)}{tender.showExactAddress && canSee ? "" : "xxx"} {project?.city} · {label(PROJECT_KINDS, project?.projectKind)} · {label(PROPERTY_TYPES, project?.propertyType)}{project?.units ? ` · ${project.units} Einheiten` : ""}</p>
          </div>
          {tender.description && <Panel title="Beschreibung"><p className="whitespace-pre-line text-sm">{tender.description}</p>{project?.description && <p className="mt-3 whitespace-pre-line text-sm text-ink-2">{project.description}</p>}</Panel>}
          <Panel title={`Leistungsverzeichnis (${n} Positionen)`} padded={false}>
            {canSee ? (
              <div className="max-h-[560px] overflow-auto">
                <table className="tbl"><thead><tr><th>OZ</th><th>Kurztext</th><th className="num">Menge</th><th>Einheit</th></tr></thead>
                  <tbody>{sections.map((sec) => [
                    <tr key={sec.id}><td colSpan={4} className="bg-subtle font-medium">{sec.ordinal} {sec.title}</td></tr>,
                    ...items.filter((i) => i.sectionId === sec.id).map((i) => (
                      <tr key={i.id}><td className="font-mono text-xs text-ink-3">{i.ordinal}</td><td><div>{i.shortText}</div>{i.longText && <div className="mt-0.5 whitespace-pre-line text-xs text-ink-3">{i.longText}</div>}{i.itemType !== "normal" && <Badge className="mt-1">{i.itemType === "contingency" ? "Bedarfsposition" : "Alternativposition"}</Badge>}</td><td className="num">{formatQty(i.quantity)}</td><td>{i.unit}</td></tr>
                    )),
                  ])}</tbody></table>
              </div>
            ) : (
              <div className="p-4 text-sm text-ink-2">
                <div className="mb-2 font-medium text-ink">Gliederung</div>
                <ul className="mb-4 list-inside list-disc">{sections.map((x) => <li key={x.id}>{x.ordinal} {x.title}</li>)}</ul>
                <Link href={`/login?next=/auftraege/${id}`} className={buttonClass("secondary", "sm")}>Anmelden, um alle Positionen zu sehen</Link>
              </div>
            )}
          </Panel>
          <Panel title="Unterlagen">
            {!docs.length ? <p className="text-sm text-ink-3">Keine Unterlagen hinterlegt.</p> : (
              <ul className="divide-y divide-border text-sm">{docs.map((doc) => <li key={doc.id} className="flex items-center justify-between py-2"><span>{doc.name} <span className="text-xs text-ink-3">({doc.category})</span></span>{canSee ? <a className="text-brand" href={`/api/dokumente/${doc.id}`}>Herunterladen</a> : <span className="text-xs text-ink-3">nach Anmeldung</span>}</li>)}</ul>
            )}
          </Panel>
          <Panel title="Rückfragen">
            {qa.length ? <ul className="space-y-3 text-sm">{qa.map((q) => <li key={q.id}><div className="font-medium">{q.question}</div><div className="mt-0.5 text-ink-2">{q.answer ?? <span className="text-ink-3">Noch nicht beantwortet</span>}</div></li>)}</ul> : <p className="text-sm text-ink-3">Noch keine Rückfragen.</p>}
            {isContractor && !isOwner && open && <div className="mt-4"><QuestionForm tenderId={id} /></div>}
          </Panel>
        </div>
        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <Panel>
            <div className="text-xs text-ink-3">Geschätztes Auftragsvolumen</div>
            <div className="text-xl font-semibold tabular">{tender.estimatedVolumeCents && (tender.showBudget || true) ? `ca. ${formatEUR(tender.estimatedVolumeCents, { compact: true })}` : "Offen"}</div>
            <div className="mt-1 text-xs text-ink-3">Schätzung des Auftraggebers, keine Budgetzusage.</div>
            <div className="mt-4"><KeyValue items={[
              ["Angebotsfrist", <span key="d">{formatDate(tender.bidDeadline)}{d != null && d >= 0 && <span className="text-ink-3"> (noch {d} Tage)</span>}</span>],
              ["Ausführung", `${formatDate(tender.executionStart)} – ${formatDate(tender.executionEnd)}`],
              ["Vertragsart", CONTRACT_TYPES[tender.contractType]],
              ["Material", tender.materialIncluded ? "inklusive" : "bauseits"],
              ["Besichtigung", tender.siteVisit],
            ]} /></div>
            <div className="mt-4 space-y-2">
              {isOwner ? <Link href={`/app/ausschreibungen/${id}`} className={buttonClass("primary", "md", "w-full")}>Ausschreibung verwalten</Link>
                : !s ? <Link href={`/login?next=/app/angebote/${id}`} className={buttonClass("primary", "md", "w-full")}>Angebot abgeben</Link>
                : isContractor && open ? <Link href={`/app/angebote/${id}`} className={buttonClass("primary", "md", "w-full")}>Angebot erstellen</Link>
                : null}
              {s && !isOwner && <BookmarkButton tenderId={id} bookmarked={bookmarked} />}
            </div>
          </Panel>
          <Panel title="Auftraggeber">
            {tender.showClientName ? <div className="text-sm"><div className="font-medium">{client?.name}</div><div className="text-ink-3">{client?.city}</div></div> : <p className="text-sm text-ink-3">Der Auftraggeber wird nach Einladung bzw. Angebotsabgabe sichtbar.</p>}
          </Panel>
          <Panel title="Anforderungen">
            <KeyValue items={[["Versicherung", tender.insuranceRequirements], ["Qualifikation", tender.qualificationRequirements], ["Gewährleistung", tender.warrantyMonths ? `${tender.warrantyMonths} Monate` : null], ["Sicherheitseinbehalt", tender.retentionBp ? `${tender.retentionBp / 100} %` : "keiner"]]} />
          </Panel>
          {!s && <Alert tone="info">Als Handwerksbetrieb <Link className="underline" href="/registrieren?rolle=handwerker">kostenlos registrieren</Link>, um Unterlagen zu laden und Angebote abzugeben.</Alert>}
        </aside>
      </div>
    </div>
  );
}
