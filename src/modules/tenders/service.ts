import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db, schema, type Tx } from "@/db";
import { assertCan, type Actor } from "@/lib/actor";
import { audit } from "@/lib/audit";
import { invalid, notFound } from "@/lib/errors";
import { nextNumber } from "@/lib/sequences";
import { randomToken, sha256 } from "@/lib/hash";
import { centroidForPostalCode } from "@/db/catalog";
import { appendGenerated, boqEstimateCents, snapshotBoq } from "@/modules/boq/service";
import { generateBoqItems, pruneAnswers, validateAnswers, type Answers } from "@/modules/questionnaire/engine";
import { loadQuestionnaire } from "@/modules/questionnaire/repo";
import { scoreContractor } from "@/modules/matching/score";

// ------------------------------------------------------------------ Projekte
export type ProjectInput = {
  name: string; projectKind: string; propertyType: string; street?: string | null; postalCode: string; city: string;
  units?: number | null; grossFloorAreaM2?: string | null; description?: string | null; budgetCents?: number | null;
  startDate?: string | null; endDate?: string | null; clientName?: string | null; architectName?: string | null; siteManagerName?: string | null; contactName?: string | null;
  isDemo?: boolean;
};

export async function createProject(actor: Actor, input: ProjectInput) {
  assertCan(actor, "project.manage");
  if (!input.name.trim()) throw invalid("Projektname fehlt.");
  if (!/^\d{5}$/.test(input.postalCode)) throw invalid("Bitte eine gültige fünfstellige Postleitzahl angeben.");
  const c = centroidForPostalCode(input.postalCode);
  return db.transaction(async (tx) => {
    const [p] = await tx.insert(schema.projects).values({
      ...input, organizationId: actor.orgId, createdById: actor.userId,
      lat: c ? String(c[0]) : null, lng: c ? String(c[1]) : null,
    }).returning();
    await tx.insert(schema.projectMembers).values({ projectId: p.id, organizationId: actor.orgId, role: "owner" });
    await audit(tx, { orgId: actor.orgId, userId: actor.userId, action: "project.created", entity: "project", entityId: p.id });
    return p;
  });
}

// ------------------------------------------------------------------ Entwürfe (Wizard)
export type DraftData = {
  projectKind?: string; propertyType?: string;
  projectMode?: "new" | "existing"; projectId?: string; scope?: "single" | "multi" | "gc";
  tradeIds?: string[];
  answers?: Record<string, Answers>; // je tradeId
  sources?: Record<string, Record<string, string>>; // je tradeId → questionKey → valueSource
  project?: Partial<ProjectInput> & { bidDeadline?: string; executionStart?: string; executionEnd?: string; siteVisit?: string; estimatedVolume?: string };
  visibility?: { showExactAddress?: boolean; showClientName?: boolean; showBudget?: boolean };
  terms?: {
    contractType?: "unit_price" | "lump_sum" | "hourly"; materialIncluded?: boolean; contractBasis?: string; paymentTermsDays?: number;
    progressPayments?: boolean; discountPct?: string; discountDays?: number; retentionPct?: string; warrantyMonths?: number;
    insuranceRequirements?: string; qualificationRequirements?: string; otherTerms?: string; confirmed?: boolean;
  };
  publication?: { mode?: "public" | "private" | "invited" | "network" | "mixed"; inviteEmails?: string; inviteRecommended?: boolean; /** Direktanfrage aus einem Betriebsprofil */ directOrgIds?: string[] };
  aiPrompt?: string;
  boqId?: string;
  boqGeneratedFor?: string; // Hash der Antworten, aus denen das LV generiert wurde
};

export async function createDraft(actor: Actor, mode: "guided" | "professional" | "ai", projectId?: string | null) {
  assertCan(actor, "tender.manage");
  const data: DraftData = projectId ? { projectMode: "existing", projectId } : {};
  const [d] = await db.insert(schema.tenderDrafts).values({ organizationId: actor.orgId, createdById: actor.userId, mode, data, projectId: projectId ?? null }).returning();
  return d;
}

export async function loadDraft(actor: Actor, draftId: string) {
  const d = await db.query.tenderDrafts.findFirst({ where: and(eq(schema.tenderDrafts.id, draftId), eq(schema.tenderDrafts.organizationId, actor.orgId)) });
  if (!d) throw notFound("Entwurf nicht gefunden.");
  return d;
}

/** Autosave: übernimmt einen Patch auf data (flach je Abschnitt) und den aktuellen Schritt. */
export async function saveDraft(actor: Actor, draftId: string, patch: Partial<DraftData>, step?: string) {
  assertCan(actor, "tender.manage");
  const d = await loadDraft(actor, draftId);
  if (d.status !== "in_progress") throw invalid("Dieser Entwurf wurde bereits veröffentlicht.");
  const data = { ...(d.data as DraftData), ...patch };
  const title = data.project?.name ?? d.title;
  await db.update(schema.tenderDrafts).set({ data, step: step ?? d.step, title, updatedAt: new Date(), projectId: data.projectMode === "existing" ? data.projectId ?? null : d.projectId })
    .where(eq(schema.tenderDrafts.id, draftId));
  return data;
}

export async function duplicateDraftFromTender(actor: Actor, tenderId: string) {
  const t = await db.query.tenders.findFirst({ where: and(eq(schema.tenders.id, tenderId), eq(schema.tenders.organizationId, actor.orgId)) });
  if (!t?.draftId) throw notFound("Ausschreibung ohne Entwurf kann nicht dupliziert werden.");
  const src = await loadDraft(actor, t.draftId);
  const data = { ...(src.data as DraftData), boqId: undefined, boqGeneratedFor: undefined };
  const [d] = await db.insert(schema.tenderDrafts).values({ organizationId: actor.orgId, createdById: actor.userId, mode: src.mode, data, title: `${src.title ?? t.title} (Kopie)` }).returning();
  return d;
}

/** Generiert (bzw. ergänzt) das LV des Entwurfs aus den Fragebogen-Antworten. */
export async function generateDraftBoq(actor: Actor, draftId: string, opts: { replace: boolean }) {
  assertCan(actor, "tender.manage");
  const d = await loadDraft(actor, draftId);
  const data = d.data as DraftData;
  const tradeIds = data.tradeIds ?? [];
  if (!tradeIds.length) throw invalid("Bitte zuerst mindestens ein Gewerk auswählen.");
  const trades = await db.select().from(schema.trades).where(inArray(schema.trades.id, tradeIds));
  return db.transaction(async (tx) => {
    let boqId = data.boqId;
    if (boqId && opts.replace) {
      await tx.delete(schema.billOfQuantitiesItems).where(eq(schema.billOfQuantitiesItems.boqId, boqId));
      await tx.delete(schema.billOfQuantitiesSections).where(eq(schema.billOfQuantitiesSections.boqId, boqId));
    }
    if (!boqId) {
      const [b] = await tx.insert(schema.billOfQuantities).values({ draftId, organizationId: actor.orgId, title: data.project?.name ?? "Leistungsverzeichnis" }).returning();
      boqId = b.id;
    }
    for (const tid of tradeIds) {
      const trade = trades.find((t) => t.id === tid)!;
      const qn = await loadQuestionnaire(tid);
      const answers = pruneAnswers(qn.questions, data.answers?.[tid] ?? {});
      const items = generateBoqItems(qn.rules, answers, qn.questions);
      await appendGenerated(tx, boqId, items, tradeIds.length > 1 ? trade.name : undefined);
    }
    const generatedFor = sha256(JSON.stringify(data.answers ?? {}));
    await tx.update(schema.tenderDrafts).set({ data: { ...data, boqId, boqGeneratedFor: generatedFor }, updatedAt: new Date() }).where(eq(schema.tenderDrafts.id, draftId));
    return boqId;
  });
}

// ------------------------------------------------------------------ Vollständigkeit
export type CompletenessCheck = { key: string; label: string; ok: boolean; weight: number; hint?: string; severity: "required" | "recommended" };

export async function draftCompleteness(actor: Actor, draftId: string) {
  const d = await loadDraft(actor, draftId);
  const data = d.data as DraftData;
  const checks: CompletenessCheck[] = [];
  const add = (c: CompletenessCheck) => checks.push(c);
  add({ key: "kind", label: "Art des Vorhabens", ok: !!data.projectKind, weight: 5, severity: "required" });
  add({ key: "property", label: "Immobilienart", ok: !!data.propertyType, weight: 5, severity: "required" });
  add({ key: "trades", label: "Gewerk(e) gewählt", ok: !!data.tradeIds?.length, weight: 10, severity: "required" });
  let openQuestions = 0, unknown = 0, missingRequired = 0, sensitiveUnknown = 0;
  const missingLabels: string[] = [];
  for (const tid of data.tradeIds ?? []) {
    const qn = await loadQuestionnaire(tid);
    const a = data.answers?.[tid] ?? {};
    const issues = validateAnswers(qn.questions, a);
    missingRequired += issues.length;
    for (const i of issues) missingLabels.push(`„${qn.questions.find((q) => q.key === i.key)?.label ?? i.key}“: ${i.message}`);
    for (const q of qn.questions) {
      if (a[q.key] === "__unknown__") { unknown++; if (q.technicalSensitive) sensitiveUnknown++; }
      else if (a[q.key] === undefined) openQuestions++;
    }
  }
  add({ key: "questions", label: "Pflichtfragen beantwortet", ok: missingRequired === 0, weight: 15, severity: "required", hint: missingRequired ? missingLabels.slice(0, 4).join(" ") : undefined });
  add({ key: "unknowns", label: "Technische Anforderungen geklärt", ok: sensitiveUnknown === 0, weight: 5, severity: "recommended", hint: sensitiveUnknown ? `${sensitiveUnknown} technische Angabe(n) „noch nicht bekannt“. Bieter werden darauf hingewiesen.` : undefined });
  const p = data.project ?? {};
  const projectOk = data.projectMode === "existing" ? !!data.projectId : !!(p.name && p.postalCode && p.city);
  add({ key: "project", label: "Projektdaten (Name, PLZ, Ort)", ok: projectOk, weight: 10, severity: "required" });
  add({ key: "deadline", label: "Angebotsfrist", ok: !!p.bidDeadline && new Date(p.bidDeadline) > new Date(), weight: 10, severity: "required", hint: p.bidDeadline && new Date(p.bidDeadline) <= new Date() ? "Die Frist liegt in der Vergangenheit." : undefined });
  add({ key: "period", label: "Ausführungszeitraum", ok: !!p.executionStart, weight: 5, severity: "recommended" });
  const docs = await db.select({ id: schema.documents.id }).from(schema.documents).where(eq(schema.documents.draftId, draftId));
  add({ key: "documents", label: "Unterlagen (Pläne, Fotos)", ok: docs.length > 0, weight: 5, severity: "recommended", hint: "Pläne oder Fotos erhöhen die Zahl und Qualität der Angebote." });
  let items: { quantity: string; quantitySource: string; shortText: string }[] = [];
  if (data.boqId) items = await db.select({ quantity: schema.billOfQuantitiesItems.quantity, quantitySource: schema.billOfQuantitiesItems.quantitySource, shortText: schema.billOfQuantitiesItems.shortText }).from(schema.billOfQuantitiesItems).where(eq(schema.billOfQuantitiesItems.boqId, data.boqId));
  add({ key: "boq", label: "Leistungsverzeichnis mit Positionen", ok: items.length > 0, weight: 15, severity: "required" });
  const zeroQty = items.filter((i) => Number(i.quantity) <= 0).length;
  add({ key: "quantities", label: "Alle Mengen angegeben", ok: items.length > 0 && zeroQty === 0, weight: 5, severity: "required", hint: zeroQty ? `${zeroQty} Position(en) ohne Menge.` : undefined });
  add({ key: "terms", label: "Vertragsbedingungen bestätigt", ok: !!data.terms?.confirmed, weight: 5, severity: "required" });
  add({ key: "publication", label: "Art der Veröffentlichung gewählt", ok: !!data.publication?.mode, weight: 5, severity: "required" });
  const total = checks.reduce((a, c) => a + c.weight, 0);
  const score = Math.round((checks.filter((c) => c.ok).reduce((a, c) => a + c.weight, 0) / total) * 100);
  const blocking = checks.filter((c) => c.severity === "required" && !c.ok);
  return { score, checks, blocking, openQuestions, unknown };
}

// ------------------------------------------------------------------ Veröffentlichung
const bp = (pct?: string) => (pct ? Math.round(Number(pct.replace(",", ".")) * 100) : 0);

export async function publishDraft(actor: Actor, draftId: string, opts: { asDraft?: boolean } = {}) {
  assertCan(actor, "tender.manage");
  const comp = await draftCompleteness(actor, draftId);
  if (!opts.asDraft && comp.blocking.length) throw invalid(`Veröffentlichung nicht möglich: ${comp.blocking.map((b) => b.label).join(", ")}.`);
  const d = await loadDraft(actor, draftId);
  const data = d.data as DraftData;
  const p = data.project ?? {};
  const trades = await db.select().from(schema.trades).where(inArray(schema.trades.id, data.tradeIds ?? []));
  const tenderIds = await db.transaction(async (tx) => {
    let projectId = data.projectMode === "existing" ? data.projectId : undefined;
    if (projectId) {
      const proj = await tx.query.projects.findFirst({ where: and(eq(schema.projects.id, projectId), eq(schema.projects.organizationId, actor.orgId)) });
      if (!proj) throw notFound("Projekt nicht gefunden.");
    } else {
      const c = centroidForPostalCode(p.postalCode);
      const [proj] = await tx.insert(schema.projects).values({
        organizationId: actor.orgId, createdById: actor.userId, name: p.name!, projectKind: data.projectKind ?? "sonstiges",
        propertyType: data.propertyType ?? "sonstige", street: p.street ?? null, postalCode: p.postalCode!, city: p.city!,
        units: p.units ?? null, description: p.description ?? null, clientName: p.clientName ?? null, architectName: p.architectName ?? null,
        siteManagerName: p.siteManagerName ?? null, contactName: p.contactName ?? null, startDate: p.executionStart || null, endDate: p.executionEnd || null,
        lat: c ? String(c[0]) : null, lng: c ? String(c[1]) : null,
      }).returning();
      projectId = proj.id;
      await tx.insert(schema.projectMembers).values({ projectId, organizationId: actor.orgId, role: "owner" });
    }
    const ids: string[] = [];
    // Paketvergabe: eine Ausschreibung mit allen Leistungen (ein Anbieter, z. B. Generalunternehmer)
    const pkg = data.scope === "gc" && trades.length > 1;
    const ordered = (data.tradeIds ?? []).map((id) => trades.find((t) => t.id === id)).filter((t): t is (typeof trades)[number] => !!t);
    const multi = trades.length > 1 && !pkg;
    for (const trade of pkg ? ordered.slice(0, 1) : ordered) {
      const n = await nextNumber(tx, actor.orgId, "tender");
      const [t] = await tx.insert(schema.tenders).values({
        organizationId: actor.orgId, projectId: projectId!, tradeId: trade.id, draftId,
        number: `A-${new Date().getFullYear()}-${String(n).padStart(4, "0")}`,
        title: pkg ? `Paket: ${ordered.map((t) => t.name).join(", ")} – ${p.name ?? "Projekt"}`.slice(0, 300) : `${trade.name} – ${p.name ?? "Projekt"}`, description: p.description ?? null,
        packageTradeIds: pkg ? ordered.map((t) => t.id) : [],
        status: opts.asDraft ? "draft" : "published",
        visibility: data.publication?.mode ?? "public",
        contractType: data.terms?.contractType ?? "unit_price", materialIncluded: data.terms?.materialIncluded ?? true,
        contractBasis: data.terms?.contractBasis ?? null, paymentTermsDays: data.terms?.paymentTermsDays ?? 30,
        progressPayments: data.terms?.progressPayments ?? true, discountBp: bp(data.terms?.discountPct) || null, discountDays: data.terms?.discountDays ?? null,
        retentionBp: bp(data.terms?.retentionPct), warrantyMonths: data.terms?.warrantyMonths ?? null,
        insuranceRequirements: data.terms?.insuranceRequirements ?? null, qualificationRequirements: data.terms?.qualificationRequirements ?? null,
        otherTerms: data.terms?.otherTerms ?? null, termsConfirmedAt: data.terms?.confirmed ? new Date() : null,
        bidDeadline: p.bidDeadline ? new Date(p.bidDeadline) : null, executionStart: p.executionStart || null, executionEnd: p.executionEnd || null,
        siteVisit: p.siteVisit ?? null,
        showExactAddress: data.visibility?.showExactAddress ?? false, showClientName: data.visibility?.showClientName ?? true, showBudget: data.visibility?.showBudget ?? false,
        completeness: comp.score, publishedAt: opts.asDraft ? null : new Date(),
      }).returning();
      ids.push(t.id);
      // LV: bei einem Gewerk wird das LV des Entwurfs übernommen; bei mehreren je Gewerk die passenden Titel kopiert
      if (data.boqId) {
        const srcSections = await tx.select().from(schema.billOfQuantitiesSections).where(eq(schema.billOfQuantitiesSections.boqId, data.boqId)).orderBy(asc(schema.billOfQuantitiesSections.sortOrder));
        const srcItems = await tx.select().from(schema.billOfQuantitiesItems).where(eq(schema.billOfQuantitiesItems.boqId, data.boqId)).orderBy(asc(schema.billOfQuantitiesItems.sortOrder));
        const [boq] = await tx.insert(schema.billOfQuantities).values({ tenderId: t.id, organizationId: actor.orgId, title: t.title }).returning();
        const relevant = multi ? srcSections.filter((s) => s.title.startsWith(`${trade.name} – `)) : srcSections;
        const map = new Map<string, string>();
        for (const s of relevant) {
          const [ns] = await tx.insert(schema.billOfQuantitiesSections).values({ boqId: boq.id, ordinal: s.ordinal, title: multi ? s.title.slice(trade.name.length + 3) : s.title, sortOrder: s.sortOrder }).returning();
          map.set(s.id, ns.id);
        }
        const its = srcItems.filter((i) => (multi ? i.sectionId && map.has(i.sectionId) : true));
        if (its.length) await tx.insert(schema.billOfQuantitiesItems).values(its.map(({ id: _i, boqId: _b, sectionId, ...rest }) => ({ ...rest, boqId: boq.id, sectionId: sectionId ? map.get(sectionId) ?? null : null })));
        const { renumber } = await import("@/modules/boq/service");
        await renumber(tx, boq.id);
        const est = boqEstimateCents(its);
        const vol = p.estimatedVolume ? Math.round(Number(String(p.estimatedVolume).replace(/\./g, "").replace(",", ".")) * 100) : null;
        await tx.update(schema.tenders).set({ estimatedVolumeCents: vol && !multi ? vol : est }).where(eq(schema.tenders.id, t.id));
        if (!opts.asDraft) await snapshotBoq(tx, boq.id, "Veröffentlichung", actor.userId);
      }
      // Dokumente des Entwurfs an Ausschreibung hängen
      await tx.update(schema.documents).set({ tenderId: t.id, projectId: projectId! }).where(and(eq(schema.documents.draftId, draftId), sql`${schema.documents.tenderId} is null`));
      await audit(tx, { orgId: actor.orgId, userId: actor.userId, action: opts.asDraft ? "tender.saved_as_draft" : "tender.published", entity: "tender", entityId: t.id });
    }
    await tx.update(schema.tenderDrafts).set({ status: "converted", projectId: projectId!, updatedAt: new Date() }).where(eq(schema.tenderDrafts.id, draftId));
    return ids;
  });
  // Einladungen (nach Commit)
  const emails = (data.publication?.inviteEmails ?? "").split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean);
  for (const tid of tenderIds) {
    if (emails.length) await inviteByEmail(actor, tid, emails);
    for (const oid of data.publication?.directOrgIds ?? []) if (oid !== actor.orgId) await inviteOrganization(actor, tid, oid, "manual");
    if (data.publication?.inviteRecommended) {
      const rec = await recommendContractors(actor, tid);
      const top = rec.filter((r) => r.eligible).slice(0, 5);
      for (const r of top) await inviteOrganization(actor, tid, r.contractorId, "recommended", r.score);
    }
  }
  return tenderIds;
}

export async function publishTender(actor: Actor, tenderId: string) {
  assertCan(actor, "tender.manage");
  const t = await db.query.tenders.findFirst({ where: and(eq(schema.tenders.id, tenderId), eq(schema.tenders.organizationId, actor.orgId)) });
  if (!t) throw notFound();
  if (t.status !== "draft") throw invalid("Ausschreibung ist bereits veröffentlicht.");
  if (!t.bidDeadline || t.bidDeadline < new Date()) throw invalid("Bitte eine Angebotsfrist in der Zukunft setzen.");
  if (!t.termsConfirmedAt) throw invalid("Bitte zuerst die Vertragsbedingungen bestätigen.");
  const boq = await db.query.billOfQuantities.findFirst({ where: eq(schema.billOfQuantities.tenderId, tenderId) });
  const n = boq ? (await db.select({ c: sql<number>`count(*)` }).from(schema.billOfQuantitiesItems).where(eq(schema.billOfQuantitiesItems.boqId, boq.id)))[0].c : 0;
  if (!boq || Number(n) === 0) throw invalid("Das Leistungsverzeichnis enthält keine Positionen.");
  await db.transaction(async (tx) => {
    await tx.update(schema.tenders).set({ status: "published", publishedAt: new Date(), updatedAt: new Date() }).where(eq(schema.tenders.id, tenderId));
    await snapshotBoq(tx, boq.id, "Veröffentlichung", actor.userId);
    await audit(tx, { orgId: actor.orgId, userId: actor.userId, action: "tender.published", entity: "tender", entityId: tenderId });
  });
}

export async function closeBidding(actor: Actor, tenderId: string) {
  assertCan(actor, "tender.manage");
  const r = await db.update(schema.tenders).set({ status: "bidding_closed", updatedAt: new Date() })
    .where(and(eq(schema.tenders.id, tenderId), eq(schema.tenders.organizationId, actor.orgId), eq(schema.tenders.status, "published"))).returning();
  if (!r.length) throw invalid("Angebotsphase kann nur bei veröffentlichten Ausschreibungen beendet werden.");
  await audit(db, { orgId: actor.orgId, userId: actor.userId, action: "tender.bidding_closed", entity: "tender", entityId: tenderId });
}

// ------------------------------------------------------------------ Einladungen
async function loadOwnTender(actor: Actor, tenderId: string) {
  const t = await db.query.tenders.findFirst({ where: and(eq(schema.tenders.id, tenderId), eq(schema.tenders.organizationId, actor.orgId)) });
  if (!t) throw notFound("Ausschreibung nicht gefunden.");
  return t;
}

async function queueInvitationEmail(tx: Tx | typeof db, tender: typeof schema.tenders.$inferSelect, email: string, token: string, clientName: string) {
  const link = `/einladung/${token}`;
  await tx.insert(schema.emailOutbox).values({
    toEmail: email, relatedTenderId: tender.id,
    subject: `Einladung zur Angebotsabgabe: ${tender.title}`,
    body: `${clientName} lädt Sie ein, ein Angebot für „${tender.title}“ abzugeben.\n\nAngebotsfrist: ${tender.bidDeadline?.toLocaleDateString("de-DE") ?? "–"}\nUnterlagen ansehen und Angebot vorbereiten: ${link}\n\n(Demo-Modus: Diese E-Mail wurde NICHT versendet.)`,
  });
}

export async function inviteByEmail(actor: Actor, tenderId: string, emails: string[]) {
  assertCan(actor, "tender.manage");
  const t = await loadOwnTender(actor, tenderId);
  if (t.status === "draft") throw invalid("Bitte die Ausschreibung zuerst veröffentlichen.");
  const valid = emails.filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));
  if (!valid.length) throw invalid("Keine gültige E-Mail-Adresse angegeben.");
  const org = await db.query.organizations.findFirst({ where: eq(schema.organizations.id, actor.orgId) });
  const created: { email: string; token: string }[] = [];
  for (const email of valid) {
    // Bestehende Firma mit Nutzer dieser E-Mail? → direkt verknüpfen
    const user = await db.query.users.findFirst({ where: eq(schema.users.email, email) });
    let contractorOrgId: string | null = null;
    if (user) {
      const m = await db.select({ orgId: schema.organizationMembers.organizationId }).from(schema.organizationMembers)
        .innerJoin(schema.organizations, eq(schema.organizations.id, schema.organizationMembers.organizationId))
        .where(and(eq(schema.organizationMembers.userId, user.id), inArray(schema.organizations.kind, ["contractor", "both"])));
      contractorOrgId = m[0]?.orgId ?? null;
    }
    const token = randomToken();
    const r = await db.insert(schema.tenderInvitations).values({ tenderId, email, contractorOrgId, tokenHash: sha256(token), source: "manual" })
      .onConflictDoNothing().returning();
    if (r.length) {
      await queueInvitationEmail(db, t, email, token, org?.name ?? "Ein Auftraggeber");
      created.push({ email, token });
    }
  }
  await audit(db, { orgId: actor.orgId, userId: actor.userId, action: "tender.invited", entity: "tender", entityId: tenderId, data: { emails: created.map((c) => c.email) } });
  return created;
}

export async function inviteOrganization(actor: Actor, tenderId: string, contractorOrgId: string, source: "recommended" | "network" | "manual", score?: number) {
  assertCan(actor, "tender.manage");
  const t = await loadOwnTender(actor, tenderId);
  const member = await db.select({ email: schema.users.email }).from(schema.organizationMembers)
    .innerJoin(schema.users, eq(schema.users.id, schema.organizationMembers.userId))
    .where(eq(schema.organizationMembers.organizationId, contractorOrgId)).orderBy(asc(schema.organizationMembers.createdAt)).limit(1);
  const org = await db.query.organizations.findFirst({ where: eq(schema.organizations.id, contractorOrgId) });
  if (!member[0] || !org) throw notFound("Unternehmen nicht gefunden.");
  const token = randomToken();
  const r = await db.insert(schema.tenderInvitations).values({ tenderId, email: member[0].email, contractorOrgId, companyName: org.name, tokenHash: sha256(token), source, matchScore: score ?? null })
    .onConflictDoNothing().returning();
  if (r.length) {
    const client = await db.query.organizations.findFirst({ where: eq(schema.organizations.id, actor.orgId) });
    await queueInvitationEmail(db, t, member[0].email, token, client?.name ?? "Ein Auftraggeber");
    await db.insert(schema.notifications).values({ organizationId: contractorOrgId, kind: "invitation", title: `Neue Einladung: ${t.title}`, link: `/handwerker/einladungen` });
  }
  return r[0] ?? null;
}

export async function findInvitationByToken(token: string) {
  return db.query.tenderInvitations.findFirst({ where: eq(schema.tenderInvitations.tokenHash, sha256(token)) });
}

/** Einladung einer Firma zuordnen (nach Login/Registrierung über den Einladungslink). */
export async function claimInvitation(actor: Actor, token: string) {
  const inv = await findInvitationByToken(token);
  if (!inv) throw notFound("Einladung nicht gefunden oder abgelaufen.");
  if (inv.contractorOrgId && inv.contractorOrgId !== actor.orgId) throw invalid("Diese Einladung gehört zu einem anderen Unternehmen.");
  await db.update(schema.tenderInvitations).set({ contractorOrgId: actor.orgId, status: inv.status === "pending" ? "viewed" : inv.status }).where(eq(schema.tenderInvitations.id, inv.id));
  return inv;
}

export async function respondToInvitation(actor: Actor, invitationId: string, accept: boolean, reason?: string) {
  const r = await db.update(schema.tenderInvitations).set({ status: accept ? "accepted" : "declined", declineReason: accept ? null : reason ?? null })
    .where(and(eq(schema.tenderInvitations.id, invitationId), eq(schema.tenderInvitations.contractorOrgId, actor.orgId))).returning();
  if (!r.length) throw notFound("Einladung nicht gefunden.");
  return r[0];
}

// ------------------------------------------------------------------ Matching
export async function recommendContractors(actor: Actor, tenderId: string) {
  const t = await loadOwnTender(actor, tenderId);
  const project = await db.query.projects.findFirst({ where: eq(schema.projects.id, t.projectId) });
  const trade = await db.query.trades.findFirst({ where: eq(schema.trades.id, t.tradeId) });
  const orgs = await db.select().from(schema.organizations).where(inArray(schema.organizations.kind, ["contractor", "both"]));
  const candidates = orgs.filter((o) => o.id !== actor.orgId);
  if (!candidates.length) return [];
  const ids = candidates.map((o) => o.id);
  const ot = await db.select().from(schema.organizationTrades).where(inArray(schema.organizationTrades.organizationId, ids));
  const certs = await db.select({ org: schema.certifications.organizationId }).from(schema.certifications).where(inArray(schema.certifications.organizationId, ids));
  const refs = await db.select({ org: schema.referenceProjects.organizationId }).from(schema.referenceProjects).where(inArray(schema.referenceProjects.organizationId, ids));
  const hist = await db.select({ org: schema.contracts.contractorOrgId }).from(schema.contracts).where(eq(schema.contracts.clientOrgId, actor.orgId));
  const invited = new Set((await db.select({ o: schema.tenderInvitations.contractorOrgId }).from(schema.tenderInvitations).where(eq(schema.tenderInvitations.tenderId, tenderId))).map((r) => r.o));
  return candidates.map((o) => ({
    ...scoreContractor({
      id: o.id, name: o.name, tradeIds: ot.filter((x) => x.organizationId === o.id).map((x) => x.tradeId),
      lat: o.lat ? Number(o.lat) : null, lng: o.lng ? Number(o.lng) : null, serviceRadiusKm: o.serviceRadiusKm,
      minOrderCents: o.minOrderCents, maxOrderCents: o.maxOrderCents, availableFrom: o.availableFrom,
      verified: o.verification === "verified", certificationCount: certs.filter((c) => c.org === o.id).length,
      referenceCount: refs.filter((r) => r.org === o.id).length, previousContractsWithClient: hist.filter((h) => h.org === o.id).length,
    }, {
      tradeId: t.tradeId, parentTradeId: trade?.parentId ?? null, lat: project?.lat ? Number(project.lat) : null, lng: project?.lng ? Number(project.lng) : null,
      volumeCents: t.estimatedVolumeCents, startDate: t.executionStart,
    }),
    city: o.city, alreadyInvited: invited.has(o.id),
  })).sort((a, b) => b.score - a.score);
}
