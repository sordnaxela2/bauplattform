import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { FileText } from "lucide-react";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/authz";
import { can } from "@/lib/permissions";
import { recommendContractors } from "@/modules/tenders/service";
import { boqEstimateCents } from "@/modules/boq/service";
import { DOC_CATEGORIES, ACCEPTED_EXT } from "@/modules/documents/service";
import { Alert, Badge, DemoBadge, KeyValue, LinkButton, PageHeader, Panel, Textarea, Select, Input } from "@/components/ui";
import { StatusBadge } from "@/components/status";
import { ActionButton, ActionForm, SubmitButton } from "@/components/forms";
import { publishTenderAction, closeBiddingAction, inviteEmailsAction, inviteOrgAction, uploadTenderDocumentAction } from "@/app/actions/tenders";
import { duplicateTenderAction } from "@/app/actions/wizard";
import { answerQuestionAction } from "@/app/actions/marketplace";
import { formatEUR } from "@/lib/money";
import { formatDate } from "@/lib/utils";
import { CONTRACT_TYPES, VISIBILITY } from "@/lib/labels";

export const metadata = { title: "Ausschreibung" };

export default async function TenderDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ neu?: string; eingestellt?: string }> }) {
  const u = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const t = await db.query.tenders.findFirst({ where: and(eq(schema.tenders.id, id), eq(schema.tenders.organizationId, u.org.id)) });
  if (!t) notFound();
  const actor = { userId: u.id, orgId: u.org.id, role: u.role };
  const manage = can(u.role, "tender.manage");
  const [project, trade, boq] = await Promise.all([
    db.query.projects.findFirst({ where: eq(schema.projects.id, t.projectId) }),
    db.query.trades.findFirst({ where: eq(schema.trades.id, t.tradeId) }),
    db.query.billOfQuantities.findFirst({ where: eq(schema.billOfQuantities.tenderId, t.id) }),
  ]);
  const items = boq ? await db.select().from(schema.billOfQuantitiesItems).where(eq(schema.billOfQuantitiesItems.boqId, boq.id)) : [];
  const invitations = await db.select({ i: schema.tenderInvitations, org: schema.organizations.name }).from(schema.tenderInvitations)
    .leftJoin(schema.organizations, eq(schema.organizations.id, schema.tenderInvitations.contractorOrgId)).where(eq(schema.tenderInvitations.tenderId, t.id)).orderBy(desc(schema.tenderInvitations.createdAt));
  const [{ bids }] = await db.select({ bids: sql<number>`count(*)` }).from(schema.bids).where(and(eq(schema.bids.tenderId, t.id), sql`${schema.bids.status} in ('submitted','awarded','rejected')`));
  const questions = await db.select({ q: schema.tenderQuestions, org: schema.organizations.name }).from(schema.tenderQuestions).leftJoin(schema.organizations, eq(schema.organizations.id, schema.tenderQuestions.askedByOrgId)).where(eq(schema.tenderQuestions.tenderId, t.id)).orderBy(asc(schema.tenderQuestions.createdAt));
  const docs = await db.select().from(schema.documents).where(eq(schema.documents.tenderId, t.id));
  const recs = t.status === "published" && manage ? (await recommendContractors(actor, t.id)).slice(0, 6) : [];
  const contract = t.status === "awarded" ? await db.query.contracts.findFirst({ where: eq(schema.contracts.tenderId, t.id) }) : null;
  const vis = VISIBILITY[t.visibility];

  return (
    <div className="space-y-6">
      <PageHeader title={t.title} subtitle={`${t.number} · ${trade?.name} · ${project?.name}`} breadcrumb={[{ href: "/app/ausschreibungen", label: "Ausschreibungen" }]}
        badges={<><StatusBadge status={t.status} />{t.isDemo && <DemoBadge />}</>}
        actions={<>
          {manage && t.status === "draft" && <ActionButton variant="primary" size="md" action={publishTenderAction.bind(null, t.id)} confirm="Jetzt veröffentlichen? Das LV wird eingefroren.">Veröffentlichen</ActionButton>}
          {Number(bids) > 0 && <LinkButton href={`/app/ausschreibungen/${t.id}/preisspiegel`}>Preisspiegel ({bids})</LinkButton>}
          {manage && t.status === "published" && <ActionButton action={closeBiddingAction.bind(null, t.id)} size="md" confirm="Angebotsphase vorzeitig beenden? Bieter können danach nichts mehr ändern.">Angebotsphase beenden</ActionButton>}
          {contract && <LinkButton href={`/app/auftraege/${contract.id}`}>Zum Auftrag {contract.number}</LinkButton>}
          {manage && t.draftId && <ActionButton action={duplicateTenderAction.bind(null, t.id)} size="md" redirectTo="/app/neu/{data}">Duplizieren</ActionButton>}
        </>} />
      {sp.eingestellt && <Alert tone="ok" title="Ihr Auftrag ist eingestellt">Willkommen! Passende Betriebe können jetzt 14 Tage lang Angebote abgeben. Sie finden Ihren Auftrag jederzeit unter „Ausschreibungen“. Neue Angebote erscheinen unter Benachrichtigungen (im Demobetrieb ohne E-Mail-Versand).</Alert>}
      {sp.neu && <Alert tone="ok" title={t.status === "draft" ? "Als Entwurf angelegt" : "Veröffentlicht"}>{t.status === "draft" ? "Die Ausschreibung ist noch nicht sichtbar. Sie können das LV weiter bearbeiten und dann veröffentlichen." : "Die Ausschreibung ist jetzt für Anbieter sichtbar. Einladungs-E-Mails liegen im Postausgang (Demo, kein Versand)."}</Alert>}
      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          <Panel title="Eckdaten">
            <KeyValue items={[
              ["Sichtbarkeit", vis?.[0] ?? t.visibility], ["Angebotsfrist", formatDate(t.bidDeadline)],
              ["Ausführung", `${formatDate(t.executionStart)} – ${formatDate(t.executionEnd)}`], ["Besichtigung", t.siteVisit || "–"],
              ["Vertrag", `${CONTRACT_TYPES[t.contractType]}, ${t.contractBasis ?? "–"}`], ["Zahlungsziel", `${t.paymentTermsDays ?? 30} Tage${t.discountBp ? `, ${t.discountBp / 100} % Skonto in ${t.discountDays ?? "–"} Tagen` : ""}`],
              ["Sicherheitseinbehalt", t.retentionBp ? `${t.retentionBp / 100} %` : "keiner"], ["Gewährleistung", t.warrantyMonths ? `${t.warrantyMonths} Monate` : "–"],
              ["Volumen (Schätzung)", formatEUR(t.estimatedVolumeCents)], ["Vollständigkeit", `${t.completeness ?? 0} %`],
            ]} />
            {t.description && <p className="mt-4 whitespace-pre-line text-sm text-ink-2">{t.description}</p>}
          </Panel>
          <Panel title="Leistungsverzeichnis" actions={boq && <LinkButton href={`/app/lv/${boq.id}`} size="sm" variant="secondary">{t.status === "draft" ? "Bearbeiten" : "Ansehen"}</LinkButton>}>
            {boq ? <p className="text-sm">{items.length} Positionen · Kostenschätzung {formatEUR(boqEstimateCents(items))} · Version {boq.version} {t.status !== "draft" && <Badge tone="info" className="ml-1">eingefroren</Badge>}</p> : <p className="text-sm text-ink-3">Kein LV.</p>}
          </Panel>
          <Panel title={`Bieterfragen (${questions.length})`}>
            {!questions.length && <p className="text-sm text-ink-3">Noch keine Fragen.</p>}
            <ul className="space-y-4">
              {questions.map(({ q, org }) => (
                <li key={q.id} className="text-sm">
                  <p><b>{org ?? "Bieter"}:</b> {q.question}</p>
                  {q.answer ? <p className="mt-1 rounded-md bg-bg p-2 text-ink-2"><b>Antwort:</b> {q.answer} {q.isPublic && <Badge tone="info">für alle Bieter sichtbar</Badge>}</p> : manage && (
                    <ActionForm action={answerQuestionAction.bind(null, q.id)} className="mt-2 space-y-2">
                      <Textarea name="answer" rows={2} required placeholder="Antwort" />
                      <label className="flex items-center gap-2 text-xs"><input type="checkbox" name="public" defaultChecked /> Antwort allen Bietern anzeigen (empfohlen, Gleichbehandlung)</label>
                      <SubmitButton size="sm">Antworten</SubmitButton>
                    </ActionForm>
                  )}
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="Unterlagen">
            <ul className="divide-y divide-border text-sm">
              {docs.map((d) => <li key={d.id} className="flex items-center gap-2 py-2"><FileText className="h-4 w-4 text-ink-3" /><a href={`/api/dokumente/${d.id}`} className="flex-1 truncate text-brand hover:underline">{d.name}</a><span className="text-xs text-ink-3">{DOC_CATEGORIES.find((c) => c[0] === d.category)?.[1]}</span>{!d.sharedWithBidders && <Badge>intern</Badge>}</li>)}
              {!docs.length && <li className="py-2 text-ink-3">Keine Unterlagen.</li>}
            </ul>
            {manage && (
              <ActionForm action={uploadTenderDocumentAction.bind(null, t.id)} resetOnSuccess className="mt-3 flex flex-wrap items-end gap-2">
                <input type="file" name="file" multiple required accept={ACCEPTED_EXT.map((e) => `.${e}`).join(",")} className="min-w-0 flex-1 text-sm" aria-label="Datei" />
                <Select name="category" className="w-44" aria-label="Kategorie">{DOC_CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
                <SubmitButton size="sm" variant="secondary">Hochladen</SubmitButton>
              </ActionForm>
            )}
          </Panel>
        </div>
        <div className="space-y-6">
          <Panel title={`Eingeladene Unternehmen (${invitations.length})`} padded={false}>
            <ul className="divide-y divide-border text-sm">
              {invitations.map(({ i, org }) => (
                <li key={i.id} className="flex items-center justify-between gap-2 px-4 py-2.5">
                  <span className="min-w-0"><span className="block truncate font-medium">{org ?? i.companyName ?? i.email}</span><span className="text-xs text-ink-3">{i.source === "recommended" ? `Empfehlung (Score ${i.matchScore ?? "–"})` : i.source === "manual" ? "per E-Mail" : i.source}{i.declineReason ? ` · Grund: ${i.declineReason}` : ""}</span></span>
                  <StatusBadge status={i.status} />
                </li>
              ))}
              {!invitations.length && <li className="px-4 py-3 text-ink-3">Noch niemand eingeladen.</li>}
            </ul>
            {manage && t.status === "published" && (
              <div className="border-t border-border p-4">
                <ActionForm action={inviteEmailsAction.bind(null, t.id)} resetOnSuccess className="space-y-2">
                  <label className="block text-sm font-medium" htmlFor="emails">Per E-Mail einladen</label>
                  <Input id="emails" name="emails" placeholder="info@betrieb.de, angebot@firma.de" required />
                  <SubmitButton size="sm" variant="secondary">Einladen</SubmitButton>
                  <p className="text-xs text-ink-3">Kein Versand in dieser Umgebung – Einladungen erscheinen unter Administration → Postausgang.</p>
                </ActionForm>
              </div>
            )}
          </Panel>
          {recs.length > 0 && (
            <Panel title="Passende Betriebe" padded={false}>
              <ul className="divide-y divide-border">
                {recs.map((r) => (
                  <li key={r.contractorId} className="px-4 py-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0"><b className="block truncate">{r.name}</b><span className="text-xs text-ink-3">{r.city}{r.distanceKm != null ? ` · ca. ${Math.round(r.distanceKm)} km` : ""}</span></span>
                      <span className="flex items-center gap-2"><Badge tone={r.score >= 70 ? "ok" : r.score >= 45 ? "warn" : "neutral"}>{r.score} / 100</Badge>
                        {r.alreadyInvited ? <Badge>eingeladen</Badge> : r.eligible ? <ActionButton action={inviteOrgAction.bind(null, t.id, r.contractorId, r.score)}>Einladen</ActionButton> : <Badge tone="bad">passt nicht</Badge>}</span>
                    </div>
                    <details className="mt-1"><summary className="cursor-pointer text-xs text-ink-2">Warum dieser Score?</summary>
                      <ul className="mt-1 space-y-0.5 text-xs text-ink-2">{r.reasons.map((x) => <li key={x.label}>{x.label}: {x.points}/{x.max} – {x.note}</li>)}</ul>
                    </details>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <p className="text-xs text-ink-3"><Link href={`/auftraege/${t.id}`} className="hover:underline">Ansicht für Anbieter öffnen →</Link></p>
        </div>
      </div>
    </div>
  );
}
