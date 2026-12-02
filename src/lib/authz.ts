import "server-only";
import { redirect } from "next/navigation";
import { and, eq, or } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSession, type SessionUser } from "./session";
import { can, type Permission } from "./permissions";
import { forbidden, notFound } from "./errors";

export async function requireUser(): Promise<SessionUser> {
  const s = await getSession();
  if (!s) redirect("/login");
  return s;
}

/** Für Server Actions: wirft statt redirect, damit Fehler im Formular angezeigt werden können. */
export async function requireUserAction(): Promise<SessionUser> {
  const s = await getSession();
  if (!s) throw forbidden("Bitte melden Sie sich an.");
  return s;
}

export function requirePermission(user: SessionUser, perm: Permission) {
  if (!can(user.role, perm)) throw forbidden();
}

/** Projekt gehört der aktiven Organisation (Auftraggeber) oder die Org ist Projektbeteiligter. */
export async function loadProjectForUser(user: SessionUser, projectId: string) {
  const project = await db.query.projects.findFirst({ where: eq(schema.projects.id, projectId) });
  if (!project) throw notFound("Projekt nicht gefunden.");
  if (project.organizationId === user.org.id) return { project, access: "owner" as const };
  const member = await db.query.projectMembers.findFirst({
    where: and(eq(schema.projectMembers.projectId, projectId), eq(schema.projectMembers.organizationId, user.org.id)),
  });
  if (!member) throw notFound("Projekt nicht gefunden.");
  return { project, access: member.role };
}

export async function loadTenderAsOwner(user: SessionUser, tenderId: string) {
  const tender = await db.query.tenders.findFirst({ where: eq(schema.tenders.id, tenderId) });
  if (!tender || tender.organizationId !== user.org.id) throw notFound("Ausschreibung nicht gefunden.");
  return tender;
}

/** Vertrag: sichtbar für Auftraggeber und Auftragnehmer, sonst 404 (keine Existenz-Leaks). */
export async function loadContractForUser(user: SessionUser, contractId: string) {
  const contract = await db.query.contracts.findFirst({
    where: and(
      eq(schema.contracts.id, contractId),
      or(eq(schema.contracts.clientOrgId, user.org.id), eq(schema.contracts.contractorOrgId, user.org.id)),
    ),
  });
  if (!contract) throw notFound("Auftrag nicht gefunden.");
  const side = contract.clientOrgId === user.org.id ? ("client" as const) : ("contractor" as const);
  return { contract, side };
}

export async function loadInvoiceForUser(user: SessionUser, invoiceId: string) {
  const invoice = await db.query.invoices.findFirst({
    where: and(
      eq(schema.invoices.id, invoiceId),
      or(eq(schema.invoices.issuerOrgId, user.org.id), eq(schema.invoices.recipientOrgId, user.org.id)),
    ),
  });
  if (!invoice) throw notFound("Rechnung nicht gefunden.");
  const side = invoice.issuerOrgId === user.org.id ? ("issuer" as const) : ("recipient" as const);
  return { invoice, side };
}

export { canViewTenderDetails } from "@/modules/tenders/access";
