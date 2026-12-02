"use server";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { withActor, str } from "./_util";
import { assertCan, type Actor } from "@/lib/actor";
import { invalid, notFound } from "@/lib/errors";
import { parseEuroToCents } from "@/lib/money";
import { audit } from "@/lib/audit";
import { createProject } from "@/modules/tenders/service";

async function ownProject(a: Actor, projectId: string) {
  const p = await db.query.projects.findFirst({ where: and(eq(schema.projects.id, projectId), eq(schema.projects.organizationId, a.orgId)) });
  if (!p) throw notFound("Projekt nicht gefunden.");
  return p;
}
const money = (fd: FormData, k: string, required = false) => {
  const v = str(fd, k);
  if (!v) { if (required) throw invalid("Betrag fehlt."); return 0; }
  const c = parseEuroToCents(v);
  if (c == null) throw invalid(`Ungültiger Betrag „${v}“.`);
  return c;
};

export async function createProjectAction(fd: FormData) {
  return withActor(async (a) => {
    const p = await createProject(a, {
      name: str(fd, "name"), projectKind: str(fd, "projectKind") || "sonstiges", propertyType: str(fd, "propertyType") || "sonstige",
      street: str(fd, "street") || null, postalCode: str(fd, "postalCode"), city: str(fd, "city"), budgetCents: money(fd, "budget") || null,
      startDate: str(fd, "startDate") || null, endDate: str(fd, "endDate") || null, description: str(fd, "description") || null,
    });
    return p.id;
  });
}

export async function addBudgetLineAction(projectId: string, fd: FormData) {
  return withActor(async (a) => {
    assertCan(a, "project.manage");
    await ownProject(a, projectId);
    const label = str(fd, "label");
    if (!label) throw invalid("Bezeichnung fehlt.");
    const tradeId = str(fd, "tradeId") || null;
    const cents = money(fd, "amount", true);
    const cg = str(fd, "costGroup");
    if (cg && !(await db.query.costGroups.findFirst({ where: eq(schema.costGroups.code, cg) }))) throw invalid(`Kostengruppe ${cg} ist unbekannt.`);
    await db.insert(schema.projectBudgets).values({ projectId, label: label.slice(0, 200), tradeId, costGroupCode: cg || null, originalCents: cents, currentCents: cents, expectedChangeCents: 0 });
    await audit(db, { orgId: a.orgId, userId: a.userId, action: "budget.line_added", entity: "project", entityId: projectId, data: { label, cents } });
  });
}

/** Budgetanpassung: Ursprungsbudget bleibt unverändert, angepasst wird das aktuelle Budget (mit Protokoll). */
export async function updateBudgetLineAction(lineId: string, fd: FormData) {
  return withActor(async (a) => {
    assertCan(a, "project.manage");
    const line = await db.query.projectBudgets.findFirst({ where: eq(schema.projectBudgets.id, lineId) });
    if (!line) throw notFound();
    await ownProject(a, line.projectId);
    const current = money(fd, "current", true), expected = money(fd, "expected");
    await db.update(schema.projectBudgets).set({ currentCents: current, expectedChangeCents: expected }).where(eq(schema.projectBudgets.id, lineId));
    await audit(db, { orgId: a.orgId, userId: a.userId, action: "budget.line_updated", entity: "project", entityId: line.projectId, data: { lineId, from: { current: line.currentCents, expected: line.expectedChangeCents }, to: { current, expected }, note: str(fd, "note") } });
  }, "Budget aktualisiert.");
}

export async function setBankAccessAction(facilityId: string, granted: boolean) {
  return withActor(async (a) => {
    assertCan(a, "financing.manage");
    const f = await db.query.financingFacilities.findFirst({ where: eq(schema.financingFacilities.id, facilityId) });
    if (!f) throw notFound();
    await ownProject(a, f.projectId);
    await db.update(schema.financingFacilities).set({ bankAccessGranted: granted }).where(eq(schema.financingFacilities.id, facilityId));
    await audit(db, { orgId: a.orgId, userId: a.userId, action: granted ? "financing.bank_access_granted" : "financing.bank_access_revoked", entity: "financing", entityId: facilityId });
  });
}
