/**
 * Rollen → Rechte. Bewusst im Code, versioniert und getestet.
 * Rechte gelten innerhalb der aktiven Organisation; projektbezogene Prüfungen in authz.ts.
 */
export const PERMISSIONS = {
  "project.manage": "Projekte anlegen und bearbeiten",
  "tender.manage": "Ausschreibungen erstellen, bearbeiten, veröffentlichen",
  "tender.award": "Aufträge vergeben",
  "bid.manage": "Angebote erstellen und abgeben",
  "changeorder.create": "Nachträge stellen",
  "changeorder.decide": "Nachträge genehmigen oder ablehnen",
  "invoice.create": "Rechnungen erstellen und einreichen",
  "invoice.approve.technical": "Rechnungen sachlich/technisch prüfen",
  "invoice.approve.commercial": "Rechnungen kaufmännisch prüfen",
  "invoice.release_payment": "Zahlungen freigeben und Zahlungseingang bestätigen",
  "controlling.view": "Baukostencontrolling einsehen",
  "financing.manage": "Finanzierung und Mittelabrufe verwalten",
  "org.manage": "Organisation und Mitglieder verwalten",
  "accounting.export": "Buchhaltungsexporte erstellen (DATEV, SEPA, E-Rechnung) und Buchhaltung einstellen",
  "api.manage": "API-Schlüssel für die Anbindung eigener Systeme verwalten",
} as const;

export type Permission = keyof typeof PERMISSIONS;
export type MemberRole =
  | "owner" | "admin" | "project_manager" | "site_manager" | "architect" | "commercial" | "accountant" | "member" | "viewer";

const ALL = Object.keys(PERMISSIONS) as Permission[];

export const ROLE_PERMISSIONS: Record<MemberRole, Permission[]> = {
  owner: ALL,
  admin: ALL,
  project_manager: [
    "project.manage", "tender.manage", "tender.award", "bid.manage", "changeorder.create", "changeorder.decide",
    "invoice.create", "invoice.approve.technical", "invoice.approve.commercial", "controlling.view", "financing.manage",
  ],
  site_manager: ["changeorder.create", "invoice.approve.technical", "controlling.view", "bid.manage", "invoice.create"],
  architect: ["tender.manage", "changeorder.decide", "invoice.approve.technical", "controlling.view"],
  commercial: ["invoice.approve.commercial", "invoice.release_payment", "controlling.view", "financing.manage", "invoice.create", "accounting.export"],
  accountant: ["invoice.release_payment", "controlling.view", "invoice.create", "accounting.export"],
  member: ["bid.manage", "changeorder.create", "invoice.create"],
  viewer: [],
};

export function can(role: MemberRole, perm: Permission) {
  return ROLE_PERMISSIONS[role]?.includes(perm) ?? false;
}
