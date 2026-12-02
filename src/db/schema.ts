/**
 * Relationales Datenmodell der Bauplattform.
 *
 * Konventionen
 * - Geldbeträge: ganzzahlige Cent (bigint, mode "number"; sicher bis ±9·10^13 €).
 * - Mengen: numeric(16,3) als String, Berechnung mit decimal.js (siehe src/lib/money.ts).
 * - Prozentsätze: Basispunkte (1 % = 100 bp) als integer.
 * - Mandantentrennung: jede fachliche Zeile hängt direkt oder über das Projekt an einer Organisation.
 *   Zugriffsprüfungen laufen serverseitig in src/lib/authz.ts.
 * - Unveränderbare Versionen (Verträge, finalisierte Rechnungen, LV-Versionen) werden als
 *   JSON-Snapshot gespeichert und nie aktualisiert.
 */
import {
  pgTable, pgEnum, uuid, text, timestamp, integer, bigint, numeric, boolean, jsonb,
  uniqueIndex, index, primaryKey, date,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();
const cents = (name: string) => bigint(name, { mode: "number" });
const qty = (name: string) => numeric(name, { precision: 16, scale: 3 });

// ---------------------------------------------------------------- Enums
export const orgKind = pgEnum("org_kind", ["client", "contractor", "both", "bank", "platform"]);
export const clientType = pgEnum("client_type", [
  "bautraeger", "projektentwickler", "bestandshalter", "generalunternehmer", "privat", "architekt", "sonstige",
]);
export const memberRole = pgEnum("member_role", [
  "owner", "admin", "project_manager", "site_manager", "architect", "commercial", "accountant", "member", "viewer",
]);
export const projectRole = pgEnum("project_role", [
  "owner", "manager", "architect", "site_manager", "commercial", "contractor", "bank", "investor", "viewer",
]);
export const verificationStatus = pgEnum("verification_status", ["unverified", "pending", "verified", "rejected"]);
export const questionType = pgEnum("question_type", [
  "single_choice", "multi_choice", "number", "text", "textarea", "boolean", "date",
]);
export const valueSource = pgEnum("value_source", ["confirmed", "estimated", "extracted", "ai_suggested", "unknown"]);
export const draftStatus = pgEnum("draft_status", ["in_progress", "converted", "archived"]);
export const tenderStatus = pgEnum("tender_status", [
  "draft", "published", "bidding_closed", "award_intended", "awarded", "cancelled",
]);
export const tenderVisibility = pgEnum("tender_visibility", ["public", "private", "invited", "network", "mixed"]);
export const contractType = pgEnum("contract_type", ["unit_price", "lump_sum", "hourly"]);
export const invitationStatus = pgEnum("invitation_status", [
  "pending", "viewed", "accepted", "declined", "bid_submitted", "awarded", "rejected",
]);
export const bidStatus = pgEnum("bid_status", ["draft", "submitted", "withdrawn", "awarded", "rejected"]);
export const contractStatus = pgEnum("contract_status", ["active", "completed", "terminated"]);
export const changeOrderStatus = pgEnum("change_order_status", ["draft", "submitted", "approved", "rejected", "withdrawn"]);
export const invoiceType = pgEnum("invoice_type", [
  "advance", "progress", "partial", "final", "correction", "cancellation",
]);
export const invoiceStatus = pgEnum("invoice_status", [
  "draft", "submitted", "technically_approved", "commercially_approved", "payment_released",
  "partially_paid", "paid", "rejected", "cancelled",
]);
export const approvalStage = pgEnum("approval_stage", ["technical", "commercial", "payment_release"]);
export const approvalDecision = pgEnum("approval_decision", ["approved", "rejected", "returned"]);
export const paymentMethod = pgEnum("payment_method", ["sepa_transfer", "manual", "other"]);
export const drawdownStatus = pgEnum("drawdown_status", ["draft", "submitted", "acknowledged", "paid_out", "rejected"]);

// ---------------------------------------------------------------- Identität & Mandanten
export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull(),
  name: text("name").notNull(),
  passwordHash: text("password_hash"),
  isPlatformAdmin: boolean("is_platform_admin").notNull().default(false),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("users_email_uq").on(t.email)]);

export const organizations = pgTable("organizations", {
  id: id(),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  kind: orgKind("kind").notNull(),
  clientType: clientType("client_type"),
  legalForm: text("legal_form"),
  street: text("street"),
  postalCode: text("postal_code"),
  city: text("city"),
  lat: numeric("lat", { precision: 9, scale: 6 }),
  lng: numeric("lng", { precision: 9, scale: 6 }),
  description: text("description"),
  website: text("website"),
  vatId: text("vat_id"),
  taxNumber: text("tax_number"),
  iban: text("iban"),
  bic: text("bic"),
  // Handwerkerprofil
  employeeCount: integer("employee_count"),
  serviceRadiusKm: integer("service_radius_km"),
  minOrderCents: cents("min_order_cents"),
  maxOrderCents: cents("max_order_cents"),
  capacityNote: text("capacity_note"),
  availableFrom: date("available_from"),
  verification: verificationStatus("verification").notNull().default("unverified"),
  /** Kontakt für Rechnungen (E-Rechnung: Verkäuferkontakt BG-6 bzw. elektronische Adresse BT-34/BT-49). */
  email: text("email"),
  phone: text("phone"),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("org_slug_uq").on(t.slug), index("org_kind_idx").on(t.kind)]);

export const organizationMembers = pgTable("organization_members", {
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: memberRole("role").notNull().default("member"),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.organizationId, t.userId] })]);

/** Rollen-/Rechte-Katalog. Die Zuordnung Rolle → Rechte liegt im Code (src/lib/permissions.ts),
 *  damit sie versioniert und testbar ist; diese Tabelle dokumentiert sie für Admin-Oberflächen. */
export const permissions = pgTable("permissions", {
  key: text("key").primaryKey(),
  description: text("description").notNull(),
});

export const certifications = pgTable("certifications", {
  id: id(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // z. B. "Betriebshaftpflicht", "Meisterbrief", "Präqualifikation"
  title: text("title").notNull(),
  validUntil: date("valid_until"),
  documentId: uuid("document_id"),
  verified: boolean("verified").notNull().default(false),
  createdAt: createdAt(),
});

export const referenceProjects = pgTable("reference_projects", {
  id: id(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  city: text("city"),
  year: integer("year"),
  volumeCents: cents("volume_cents"),
  description: text("description"),
});

// ---------------------------------------------------------------- Gewerke & Fragenkataloge
export const tradeCategories = pgTable("trade_categories", {
  id: id(),
  key: text("key").notNull(),
  name: text("name").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
}, (t) => [uniqueIndex("trade_cat_key_uq").on(t.key)]);

export const trades = pgTable("trades", {
  id: id(),
  categoryId: uuid("category_id").notNull().references(() => tradeCategories.id),
  parentId: uuid("parent_id"),
  key: text("key").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  keywords: text("keywords").array().notNull().default([]),
  icon: text("icon"),
  din276CostGroup: text("din276_cost_group"),
  hasQuestionnaire: boolean("has_questionnaire").notNull().default(false),
  active: boolean("active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
}, (t) => [uniqueIndex("trade_key_uq").on(t.key), index("trade_parent_idx").on(t.parentId)]);

export const organizationTrades = pgTable("organization_trades", {
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  tradeId: uuid("trade_id").notNull().references(() => trades.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.organizationId, t.tradeId] })]);

export const questionTemplates = pgTable("question_templates", {
  id: id(),
  tradeId: uuid("trade_id").notNull().references(() => trades.id, { onDelete: "cascade" }),
  key: text("key").notNull(),
  label: text("label").notNull(),
  help: text("help"),
  type: questionType("type").notNull(),
  unit: text("unit"),
  required: boolean("required").notNull().default(false),
  allowUnknown: boolean("allow_unknown").notNull().default(true),
  /** Fachliche Angabe (Brandschutz, Statik …): darf nie automatisch festgelegt werden. */
  technicalSensitive: boolean("technical_sensitive").notNull().default(false),
  minValue: numeric("min_value"),
  maxValue: numeric("max_value"),
  sortOrder: integer("sort_order").notNull().default(0),
  active: boolean("active").notNull().default(true),
}, (t) => [uniqueIndex("question_trade_key_uq").on(t.tradeId, t.key)]);

export const questionOptions = pgTable("question_options", {
  id: id(),
  questionId: uuid("question_id").notNull().references(() => questionTemplates.id, { onDelete: "cascade" }),
  value: text("value").notNull(),
  label: text("label").notNull(),
  help: text("help"),
  icon: text("icon"),
  sortOrder: integer("sort_order").notNull().default(0),
}, (t) => [uniqueIndex("option_q_value_uq").on(t.questionId, t.value)]);

/**
 * Sichtbarkeitsregel: Frage `questionId` wird angezeigt, wenn ALLE Regeln einer Gruppe zutreffen
 * (Gruppen werden ODER-verknüpft). Operatoren: eq, neq, includes, not_includes, gt, gte, lt, lte, answered.
 */
export const conditionalRules = pgTable("conditional_rules", {
  id: id(),
  questionId: uuid("question_id").notNull().references(() => questionTemplates.id, { onDelete: "cascade" }),
  groupNo: integer("group_no").notNull().default(0),
  dependsOnKey: text("depends_on_key").notNull(),
  operator: text("operator").notNull(),
  value: jsonb("value"),
});

/**
 * Regel, die aus Antworten LV-Positionen erzeugt. `quantityExpr` ist ein sicherer arithmetischer
 * Ausdruck über Antwort-Schlüssel (z. B. "wall_length * room_height"), ausgewertet ohne eval
 * (src/modules/questionnaire/expr.ts). `condition` nutzt dieselbe Struktur wie conditionalRules.
 */
export const boqGenerationRules = pgTable("boq_generation_rules", {
  id: id(),
  tradeId: uuid("trade_id").notNull().references(() => trades.id, { onDelete: "cascade" }),
  key: text("key").notNull(),
  sectionTitle: text("section_title").notNull(),
  shortText: text("short_text").notNull(),
  longText: text("long_text"),
  unit: text("unit").notNull(),
  quantityExpr: text("quantity_expr").notNull(),
  condition: jsonb("condition").$type<RuleCondition[][]>().notNull().default([]),
  /** Textbausteine je Antwort: {"board_type": {"gkf": "Beplankung GKF …"}} */
  textAppend: jsonb("text_append").$type<Record<string, Record<string, string>>>().notNull().default({}),
  isOptional: boolean("is_optional").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
});

export type RuleCondition = { key: string; op: string; value?: unknown };

// ---------------------------------------------------------------- Projekte & Immobilien
export const properties = pgTable("properties", {
  id: id(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  propertyType: text("property_type").notNull(),
  street: text("street"),
  postalCode: text("postal_code"),
  city: text("city"),
  units: integer("units"),
  livingAreaM2: numeric("living_area_m2", { precision: 12, scale: 2 }),
  createdAt: createdAt(),
});

export const projects = pgTable("projects", {
  id: id(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  propertyId: uuid("property_id").references(() => properties.id),
  name: text("name").notNull(),
  projectKind: text("project_kind").notNull(), // neubau, sanierung, …
  propertyType: text("property_type").notNull(),
  street: text("street"),
  postalCode: text("postal_code").notNull(),
  city: text("city").notNull(),
  lat: numeric("lat", { precision: 9, scale: 6 }),
  lng: numeric("lng", { precision: 9, scale: 6 }),
  units: integer("units"),
  grossFloorAreaM2: numeric("gross_floor_area_m2", { precision: 12, scale: 2 }),
  description: text("description"),
  clientName: text("client_name"),
  architectName: text("architect_name"),
  siteManagerName: text("site_manager_name"),
  contactName: text("contact_name"),
  startDate: date("start_date"),
  endDate: date("end_date"),
  budgetCents: cents("budget_cents"),
  /** MaBV § 3 Abs. 1: Voraussetzungen für die Fälligkeit von Käuferraten (projektbezogen). */
  buildingPermitOn: date("building_permit_on"),
  encumbranceReleaseOn: date("encumbrance_release_on"),
  isDemo: boolean("is_demo").notNull().default(false),
  createdById: uuid("created_by_id").references(() => users.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index("project_org_idx").on(t.organizationId)]);

export const projectMembers = pgTable("project_members", {
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  role: projectRole("role").notNull(),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.projectId, t.organizationId, t.role] })]);

/** DIN 276 Kostengruppen (optional). */
export const costGroups = pgTable("cost_groups", {
  code: text("code").primaryKey(), // "300", "340", "345" …
  name: text("name").notNull(),
  parentCode: text("parent_code"),
});

export const projectBudgets = pgTable("project_budgets", {
  id: id(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  tradeId: uuid("trade_id").references(() => trades.id),
  costGroupCode: text("cost_group_code").references(() => costGroups.code),
  label: text("label").notNull(),
  originalCents: cents("original_cents").notNull(),
  currentCents: cents("current_cents").notNull(),
  /** Erwartete, noch nicht eingereichte Nachträge (Schätzung des Auftraggebers). */
  expectedChangeCents: cents("expected_change_cents").notNull().default(0),
}, (t) => [index("budget_project_idx").on(t.projectId)]);

// ---------------------------------------------------------------- Auftragserstellung
export const tenderDrafts = pgTable("tender_drafts", {
  id: id(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  createdById: uuid("created_by_id").notNull().references(() => users.id),
  projectId: uuid("project_id").references(() => projects.id),
  mode: text("mode").notNull().default("guided"), // guided | professional | ai
  step: text("step").notNull().default("kind"),
  title: text("title"),
  data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
  status: draftStatus("status").notNull().default("in_progress"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index("draft_org_idx").on(t.organizationId)]);

/** Antwort auf eine gewerkspezifische Frage, inkl. Herkunft des Werts. */
export const tenderResponses = pgTable("tender_responses", {
  id: id(),
  draftId: uuid("draft_id").notNull().references(() => tenderDrafts.id, { onDelete: "cascade" }),
  tradeId: uuid("trade_id").notNull().references(() => trades.id),
  questionKey: text("question_key").notNull(),
  value: jsonb("value"),
  source: valueSource("source").notNull().default("confirmed"),
  updatedAt: updatedAt(),
}, (t) => [uniqueIndex("response_uq").on(t.draftId, t.tradeId, t.questionKey)]);

export const tenders = pgTable("tenders", {
  id: id(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  tradeId: uuid("trade_id").notNull().references(() => trades.id),
  draftId: uuid("draft_id").references(() => tenderDrafts.id),
  number: text("number").notNull(),
  title: text("title").notNull(),
  description: text("description"),
  status: tenderStatus("status").notNull().default("draft"),
  visibility: tenderVisibility("visibility").notNull().default("public"),
  contractType: contractType("contract_type").notNull().default("unit_price"),
  materialIncluded: boolean("material_included").notNull().default(true),
  contractBasis: text("contract_basis"), // z. B. "VOB/B" – Nutzerauswahl, keine Wirksamkeitsaussage
  paymentTermsDays: integer("payment_terms_days"),
  progressPayments: boolean("progress_payments").notNull().default(true),
  discountBp: integer("discount_bp"),
  discountDays: integer("discount_days"),
  retentionBp: integer("retention_bp").notNull().default(0),
  warrantyMonths: integer("warranty_months"),
  insuranceRequirements: text("insurance_requirements"),
  qualificationRequirements: text("qualification_requirements"),
  otherTerms: text("other_terms"),
  termsConfirmedAt: timestamp("terms_confirmed_at", { withTimezone: true }),
  bidDeadline: timestamp("bid_deadline", { withTimezone: true }),
  executionStart: date("execution_start"),
  executionEnd: date("execution_end"),
  siteVisit: text("site_visit"),
  estimatedVolumeCents: cents("estimated_volume_cents"),
  showExactAddress: boolean("show_exact_address").notNull().default(false),
  showClientName: boolean("show_client_name").notNull().default(true),
  showBudget: boolean("show_budget").notNull().default(false),
  completeness: integer("completeness").notNull().default(0),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex("tender_number_uq").on(t.organizationId, t.number),
  index("tender_status_idx").on(t.status, t.visibility),
  index("tender_trade_idx").on(t.tradeId),
]);

/** Gruppierung mehrerer Gewerke-Ausschreibungen eines Vorhabens. */
export const tenderPackages = pgTable("tender_packages", {
  id: id(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  createdAt: createdAt(),
});

export const tenderPackageItems = pgTable("tender_package_items", {
  packageId: uuid("package_id").notNull().references(() => tenderPackages.id, { onDelete: "cascade" }),
  tenderId: uuid("tender_id").notNull().references(() => tenders.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.packageId, t.tenderId] })]);

export const tenderInvitations = pgTable("tender_invitations", {
  id: id(),
  tenderId: uuid("tender_id").notNull().references(() => tenders.id, { onDelete: "cascade" }),
  contractorOrgId: uuid("contractor_org_id").references(() => organizations.id),
  email: text("email").notNull(),
  companyName: text("company_name"),
  tokenHash: text("token_hash").notNull(),
  source: text("source").notNull().default("manual"), // manual | recommended | network
  matchScore: integer("match_score"),
  status: invitationStatus("status").notNull().default("pending"),
  declineReason: text("decline_reason"),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("invitation_tender_email_uq").on(t.tenderId, t.email)]);

export const tenderBookmarks = pgTable("tender_bookmarks", {
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tenderId: uuid("tender_id").notNull().references(() => tenders.id, { onDelete: "cascade" }),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.userId, t.tenderId] })]);

export const tenderQuestions = pgTable("tender_questions", {
  id: id(),
  tenderId: uuid("tender_id").notNull().references(() => tenders.id, { onDelete: "cascade" }),
  askedByOrgId: uuid("asked_by_org_id").notNull().references(() => organizations.id),
  question: text("question").notNull(),
  answer: text("answer"),
  isPublic: boolean("is_public").notNull().default(true),
  createdAt: createdAt(),
  answeredAt: timestamp("answered_at", { withTimezone: true }),
});

// ---------------------------------------------------------------- Leistungsverzeichnis
export const billOfQuantities = pgTable("bill_of_quantities", {
  id: id(),
  tenderId: uuid("tender_id").references(() => tenders.id, { onDelete: "cascade" }),
  draftId: uuid("draft_id").references(() => tenderDrafts.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id),
  title: text("title").notNull(),
  currency: text("currency").notNull().default("EUR"),
  version: integer("version").notNull().default(1),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index("boq_tender_idx").on(t.tenderId), index("boq_draft_idx").on(t.draftId)]);

export const billOfQuantitiesSections = pgTable("boq_sections", {
  id: id(),
  boqId: uuid("boq_id").notNull().references(() => billOfQuantities.id, { onDelete: "cascade" }),
  parentId: uuid("parent_id"),
  ordinal: text("ordinal").notNull(), // "01", "01.02"
  title: text("title").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
}, (t) => [index("boq_section_boq_idx").on(t.boqId)]);

export const billOfQuantitiesItems = pgTable("boq_items", {
  id: id(),
  boqId: uuid("boq_id").notNull().references(() => billOfQuantities.id, { onDelete: "cascade" }),
  sectionId: uuid("section_id").references(() => billOfQuantitiesSections.id, { onDelete: "set null" }),
  ordinal: text("ordinal").notNull(), // "01.001"
  shortText: text("short_text").notNull(),
  longText: text("long_text"),
  quantity: qty("quantity").notNull().default("0"),
  unit: text("unit").notNull(),
  estUnitPriceCents: cents("est_unit_price_cents"),
  itemType: text("item_type").notNull().default("normal"), // normal | alternative | contingency (Bedarfsposition)
  materialRequirements: text("material_requirements"),
  costGroupCode: text("cost_group_code"),
  quantitySource: valueSource("quantity_source").notNull().default("confirmed"),
  generatedByRule: text("generated_by_rule"),
  comment: text("comment"),
  sortOrder: integer("sort_order").notNull().default(0),
}, (t) => [index("boq_item_boq_idx").on(t.boqId, t.sortOrder)]);

export const billOfQuantitiesVersions = pgTable("boq_versions", {
  id: id(),
  boqId: uuid("boq_id").notNull().references(() => billOfQuantities.id, { onDelete: "cascade" }),
  version: integer("version").notNull(),
  reason: text("reason").notNull(),
  snapshot: jsonb("snapshot").notNull(),
  createdById: uuid("created_by_id").references(() => users.id),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("boq_version_uq").on(t.boqId, t.version)]);

// ---------------------------------------------------------------- Dokumente
export const documents = pgTable("documents", {
  id: id(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
  tenderId: uuid("tender_id").references(() => tenders.id, { onDelete: "cascade" }),
  draftId: uuid("draft_id").references(() => tenderDrafts.id, { onDelete: "cascade" }),
  category: text("category").notNull().default("sonstiges"), // grundriss, lv, statik, foto …
  name: text("name").notNull(),
  /** Für Bieter sichtbar (nach Einladung bzw. Freischaltung). Nie öffentlich ohne Login. */
  sharedWithBidders: boolean("shared_with_bidders").notNull().default(true),
  currentVersion: integer("current_version").notNull().default(1),
  createdAt: createdAt(),
});

export const documentVersions = pgTable("document_versions", {
  id: id(),
  documentId: uuid("document_id").notNull().references(() => documents.id, { onDelete: "cascade" }),
  version: integer("version").notNull(),
  storageKey: text("storage_key").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  sha256: text("sha256").notNull(),
  uploadedById: uuid("uploaded_by_id").references(() => users.id),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("doc_version_uq").on(t.documentId, t.version)]);

// ---------------------------------------------------------------- Angebote
export const bids = pgTable("bids", {
  id: id(),
  tenderId: uuid("tender_id").notNull().references(() => tenders.id, { onDelete: "cascade" }),
  contractorOrgId: uuid("contractor_org_id").notNull().references(() => organizations.id),
  invitationId: uuid("invitation_id").references(() => tenderInvitations.id),
  status: bidStatus("status").notNull().default("draft"),
  version: integer("version").notNull().default(1),
  isAlternative: boolean("is_alternative").notNull().default(false),
  discountBp: integer("discount_bp").notNull().default(0),
  cashDiscountBp: integer("cash_discount_bp").notNull().default(0),
  cashDiscountDays: integer("cash_discount_days"),
  validUntil: date("valid_until"),
  executionStart: date("execution_start"),
  executionEnd: date("execution_end"),
  notes: text("notes"),
  deviations: text("deviations"),
  netTotalCents: cents("net_total_cents").notNull().default(0),
  submittedAt: timestamp("submitted_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index("bid_tender_idx").on(t.tenderId), uniqueIndex("bid_tender_org_alt_uq").on(t.tenderId, t.contractorOrgId, t.isAlternative)]);

export const bidItems = pgTable("bid_items", {
  id: id(),
  bidId: uuid("bid_id").notNull().references(() => bids.id, { onDelete: "cascade" }),
  boqItemId: uuid("boq_item_id").notNull().references(() => billOfQuantitiesItems.id, { onDelete: "cascade" }),
  unitPriceCents: cents("unit_price_cents"), // null = nicht angeboten
  note: text("note"),
}, (t) => [uniqueIndex("bid_item_uq").on(t.bidId, t.boqItemId)]);

export const bidVersions = pgTable("bid_versions", {
  id: id(),
  bidId: uuid("bid_id").notNull().references(() => bids.id, { onDelete: "cascade" }),
  version: integer("version").notNull(),
  snapshot: jsonb("snapshot").notNull(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("bid_version_uq").on(t.bidId, t.version)]);

// ---------------------------------------------------------------- Verträge & Nachträge
export const contracts = pgTable("contracts", {
  id: id(),
  number: text("number").notNull(),
  tenderId: uuid("tender_id").notNull().references(() => tenders.id),
  projectId: uuid("project_id").notNull().references(() => projects.id),
  clientOrgId: uuid("client_org_id").notNull().references(() => organizations.id),
  contractorOrgId: uuid("contractor_org_id").notNull().references(() => organizations.id),
  bidId: uuid("bid_id").notNull().references(() => bids.id),
  status: contractStatus("status").notNull().default("active"),
  contractType: contractType("contract_type").notNull(),
  /** Ursprüngliche Auftragssumme netto (nach Nachlass). */
  originalNetCents: cents("original_net_cents").notNull(),
  /** Ursprungssumme + genehmigte Nachträge. Wird ausschließlich durch approveChangeOrder() erhöht. */
  currentNetCents: cents("current_net_cents").notNull(),
  vatBp: integer("vat_bp").notNull().default(1900),
  reverseCharge13b: boolean("reverse_charge_13b").notNull().default(false),
  retentionBp: integer("retention_bp").notNull().default(0),
  discountBp: integer("discount_bp").notNull().default(0),
  cashDiscountBp: integer("cash_discount_bp").notNull().default(0),
  cashDiscountDays: integer("cash_discount_days"),
  paymentTermsDays: integer("payment_terms_days").notNull().default(30),
  executionStart: date("execution_start"),
  executionEnd: date("execution_end"),
  awardNote: text("award_note"), // Vergabevermerk
  awardedById: uuid("awarded_by_id").references(() => users.id),
  awardedAt: timestamp("awarded_at", { withTimezone: true }).notNull().defaultNow(),
  isDemo: boolean("is_demo").notNull().default(false),
}, (t) => [uniqueIndex("contract_number_uq").on(t.clientOrgId, t.number), index("contract_project_idx").on(t.projectId)]);

export const contractItems = pgTable("contract_items", {
  id: id(),
  contractId: uuid("contract_id").notNull().references(() => contracts.id, { onDelete: "cascade" }),
  boqItemId: uuid("boq_item_id").references(() => billOfQuantitiesItems.id),
  changeOrderId: uuid("change_order_id"),
  ordinal: text("ordinal").notNull(),
  shortText: text("short_text").notNull(),
  unit: text("unit").notNull(),
  quantity: qty("quantity").notNull(),
  unitPriceCents: cents("unit_price_cents").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
}, (t) => [index("contract_item_idx").on(t.contractId)]);

/** Unveränderbare Vertragsversionen (Version 1 = Beauftragung, weitere = genehmigte Nachträge). */
export const contractVersions = pgTable("contract_versions", {
  id: id(),
  contractId: uuid("contract_id").notNull().references(() => contracts.id, { onDelete: "cascade" }),
  version: integer("version").notNull(),
  reason: text("reason").notNull(),
  netTotalCents: cents("net_total_cents").notNull(),
  snapshot: jsonb("snapshot").notNull(),
  sha256: text("sha256").notNull(),
  createdById: uuid("created_by_id").references(() => users.id),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("contract_version_uq").on(t.contractId, t.version)]);

export const changeOrders = pgTable("change_orders", {
  id: id(),
  contractId: uuid("contract_id").notNull().references(() => contracts.id, { onDelete: "cascade" }),
  number: integer("number").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  reason: text("reason").notNull(),
  affectedContractItemId: uuid("affected_contract_item_id").references(() => contractItems.id),
  unit: text("unit").notNull(),
  quantity: qty("quantity").notNull(),
  unitPriceCents: cents("unit_price_cents").notNull(),
  netCents: cents("net_cents").notNull(),
  scheduleImpactDays: integer("schedule_impact_days").notNull().default(0),
  status: changeOrderStatus("status").notNull().default("submitted"),
  createdByOrgId: uuid("created_by_org_id").notNull().references(() => organizations.id),
  decidedById: uuid("decided_by_id").references(() => users.id),
  decisionNote: text("decision_note"),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("co_number_uq").on(t.contractId, t.number)]);

export const measurements = pgTable("measurements", {
  id: id(),
  contractId: uuid("contract_id").notNull().references(() => contracts.id, { onDelete: "cascade" }),
  contractItemId: uuid("contract_item_id").notNull().references(() => contractItems.id, { onDelete: "cascade" }),
  quantity: qty("quantity").notNull(),
  note: text("note"),
  measuredAt: date("measured_at").notNull(),
  createdById: uuid("created_by_id").references(() => users.id),
  createdAt: createdAt(),
});

export const progressReports = pgTable("progress_reports", {
  id: id(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  contractId: uuid("contract_id").references(() => contracts.id),
  percentComplete: integer("percent_complete").notNull(),
  note: text("note"),
  reportedAt: date("reported_at").notNull(),
  createdAt: createdAt(),
});

// ---------------------------------------------------------------- Rechnungen & Zahlungen
export const invoices = pgTable("invoices", {
  id: id(),
  contractId: uuid("contract_id").references(() => contracts.id),
  issuerOrgId: uuid("issuer_org_id").notNull().references(() => organizations.id),
  recipientOrgId: uuid("recipient_org_id").references(() => organizations.id),
  /** Für eigene, außerhalb der Plattform gewonnene Kunden des Handwerkers. */
  externalRecipient: jsonb("external_recipient"),
  type: invoiceType("type").notNull(),
  sequenceNo: integer("sequence_no").notNull().default(1), // n-te Abschlagsrechnung
  number: text("number"), // wird bei Einreichung vergeben (lückenlos je Aussteller)
  status: invoiceStatus("status").notNull().default("draft"),
  servicePeriodStart: date("service_period_start"),
  servicePeriodEnd: date("service_period_end"),
  issueDate: date("issue_date"),
  dueDate: date("due_date"),
  /** Kumulierte Leistung bis einschließlich dieser Rechnung, netto. */
  cumulativeNetCents: cents("cumulative_net_cents").notNull().default(0),
  previousNetCents: cents("previous_net_cents").notNull().default(0),
  periodNetCents: cents("period_net_cents").notNull().default(0),
  retentionCents: cents("retention_cents").notNull().default(0),
  vatBp: integer("vat_bp").notNull().default(1900),
  vatCents: cents("vat_cents").notNull().default(0),
  grossCents: cents("gross_cents").notNull().default(0),
  reverseCharge13b: boolean("reverse_charge_13b").notNull().default(false),
  payableCents: cents("payable_cents").notNull().default(0),
  paidCents: cents("paid_cents").notNull().default(0),
  calculation: jsonb("calculation"), // nachvollziehbare Rechenschritte
  finalSnapshot: jsonb("final_snapshot"),
  finalSha256: text("final_sha256"),
  finalizedAt: timestamp("finalized_at", { withTimezone: true }),
  correctsInvoiceId: uuid("corrects_invoice_id"),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex("invoice_number_uq").on(t.issuerOrgId, t.number),
  index("invoice_contract_idx").on(t.contractId),
]);

export const invoiceItems = pgTable("invoice_items", {
  id: id(),
  invoiceId: uuid("invoice_id").notNull().references(() => invoices.id, { onDelete: "cascade" }),
  contractItemId: uuid("contract_item_id").references(() => contractItems.id),
  ordinal: text("ordinal").notNull(),
  shortText: text("short_text").notNull(),
  unit: text("unit").notNull(),
  contractQuantity: qty("contract_quantity").notNull(),
  unitPriceCents: cents("unit_price_cents").notNull(),
  /** Kumulierte ausgeführte Menge bis zu dieser Rechnung. */
  cumulativeQuantity: qty("cumulative_quantity").notNull(),
  previousQuantity: qty("previous_quantity").notNull().default("0"),
  cumulativeNetCents: cents("cumulative_net_cents").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const invoiceApprovals = pgTable("invoice_approvals", {
  id: id(),
  invoiceId: uuid("invoice_id").notNull().references(() => invoices.id, { onDelete: "cascade" }),
  stage: approvalStage("stage").notNull(),
  decision: approvalDecision("decision").notNull(),
  approvedNetCents: cents("approved_net_cents"),
  note: text("note"),
  decidedById: uuid("decided_by_id").notNull().references(() => users.id),
  createdAt: createdAt(),
});

export const payments = pgTable("payments", {
  id: id(),
  invoiceId: uuid("invoice_id").notNull().references(() => invoices.id, { onDelete: "cascade" }),
  amountCents: cents("amount_cents").notNull(),
  paidOn: date("paid_on").notNull(),
  method: paymentMethod("method").notNull().default("manual"),
  reference: text("reference"),
  /** Plattform löst keine Zahlungen aus. Erfassung = manuelle Bestätigung durch den Auftraggeber. */
  confirmedById: uuid("confirmed_by_id").notNull().references(() => users.id),
  createdAt: createdAt(),
});

/** Zahlungsanforderungen/-freigaben gebündelt (Grundlage für SEPA-Export). */
export const paymentRequests = pgTable("payment_requests", {
  id: id(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id),
  invoiceId: uuid("invoice_id").notNull().references(() => invoices.id, { onDelete: "cascade" }),
  amountCents: cents("amount_cents").notNull(),
  status: text("status").notNull().default("released"), // released | exported | paid
  createdAt: createdAt(),
});

// ---------------------------------------------------------------- Finanzierung
export const financingFacilities = pgTable("financing_facilities", {
  id: id(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  bankOrgId: uuid("bank_org_id").references(() => organizations.id),
  name: text("name").notNull(),
  equityCents: cents("equity_cents").notNull().default(0),
  loanCents: cents("loan_cents").notNull(),
  drawnCents: cents("drawn_cents").notNull().default(0),
  /** Freigabe durch den Bauherrn: Bank darf Projektdaten sehen. */
  bankAccessGranted: boolean("bank_access_granted").notNull().default(false),
  createdAt: createdAt(),
});

export const drawdownRequests = pgTable("drawdown_requests", {
  id: id(),
  facilityId: uuid("facility_id").notNull().references(() => financingFacilities.id, { onDelete: "cascade" }),
  number: integer("number").notNull(),
  status: drawdownStatus("status").notNull().default("draft"),
  amountCents: cents("amount_cents").notNull().default(0),
  note: text("note"),
  submittedAt: timestamp("submitted_at", { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("drawdown_no_uq").on(t.facilityId, t.number)]);

export const drawdownItems = pgTable("drawdown_items", {
  drawdownId: uuid("drawdown_id").notNull().references(() => drawdownRequests.id, { onDelete: "cascade" }),
  invoiceId: uuid("invoice_id").notNull().references(() => invoices.id),
  amountCents: cents("amount_cents").notNull(),
}, (t) => [primaryKey({ columns: [t.drawdownId, t.invoiceId] })]);

// ---------------------------------------------------------------- Kommunikation & System
export const conversations = pgTable("conversations", {
  id: id(),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
  tenderId: uuid("tender_id").references(() => tenders.id, { onDelete: "cascade" }),
  contractId: uuid("contract_id").references(() => contracts.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  createdAt: createdAt(),
});

export const messages = pgTable("messages", {
  id: id(),
  conversationId: uuid("conversation_id").notNull().references(() => conversations.id, { onDelete: "cascade" }),
  authorId: uuid("author_id").notNull().references(() => users.id),
  authorOrgId: uuid("author_org_id").notNull().references(() => organizations.id),
  body: text("body").notNull(),
  createdAt: createdAt(),
});

export const notifications = pgTable("notifications", {
  id: id(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id").references(() => organizations.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  link: text("link"),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: createdAt(),
});

/** E-Mail-Postausgang. In dieser Version wird NICHTS real versendet (Demo-Modus). */
export const emailOutbox = pgTable("email_outbox", {
  id: id(),
  toEmail: text("to_email").notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  relatedTenderId: uuid("related_tender_id"),
  status: text("status").notNull().default("not_sent_demo"),
  createdAt: createdAt(),
});

export const reviews = pgTable("reviews", {
  id: id(),
  contractId: uuid("contract_id").notNull().references(() => contracts.id),
  reviewerOrgId: uuid("reviewer_org_id").notNull().references(() => organizations.id),
  revieweeOrgId: uuid("reviewee_org_id").notNull().references(() => organizations.id),
  rating: integer("rating").notNull(),
  comment: text("comment"),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("review_uq").on(t.contractId, t.reviewerOrgId)]);

export const auditLogs = pgTable("audit_logs", {
  id: id(),
  organizationId: uuid("organization_id"),
  userId: uuid("user_id"),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: uuid("entity_id"),
  data: jsonb("data"),
  createdAt: createdAt(),
}, (t) => [index("audit_entity_idx").on(t.entity, t.entityId), index("audit_org_idx").on(t.organizationId, t.createdAt)]);

export const aiRequests = pgTable("ai_requests", {
  id: id(),
  organizationId: uuid("organization_id").notNull(),
  userId: uuid("user_id").notNull(),
  feature: text("feature").notNull(),
  provider: text("provider").notNull(), // "anthropic" | "mock"
  model: text("model"),
  input: jsonb("input").notNull(),
  output: jsonb("output"),
  valid: boolean("valid"),
  error: text("error"),
  createdAt: createdAt(),
});

export const subscriptions = pgTable("subscriptions", {
  id: id(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  plan: text("plan").notNull().default("free"),
  status: text("status").notNull().default("active"),
  validUntil: date("valid_until"),
  createdAt: createdAt(),
});

/** Fortlaufende Nummernkreise (Rechnungen müssen lückenlos sein). */
export const numberSequences = pgTable("number_sequences", {
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  key: text("key").notNull(), // "invoice:2026", "tender", "contract"
  lastValue: integer("last_value").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.organizationId, t.key] })]);

// ---------------------------------------------------------------- Buchhaltung & Exporte
/** DATEV-Stammdaten je Organisation (Berater-/Mandantennummer, Kontenrahmen, Aufwandskonten). */
export const accountingSettings = pgTable("accounting_settings", {
  organizationId: uuid("organization_id").primaryKey().references(() => organizations.id, { onDelete: "cascade" }),
  chartOfAccounts: text("chart_of_accounts").notNull().default("SKR03"), // SKR03 | SKR04
  consultantNo: integer("consultant_no"),
  clientNo: integer("client_no"),
  accountLength: integer("account_length").notNull().default(4),
  fiscalYearStartMonth: integer("fiscal_year_start_month").notNull().default(1),
  expenseAccount: text("expense_account"),
  expenseAccount13b: text("expense_account_13b"),
  revenueAccount: text("revenue_account"),
  revenueAccount13b: text("revenue_account_13b"),
  firstCreditorNo: integer("first_creditor_no").notNull().default(70001),
  firstDebtorNo: integer("first_debtor_no").notNull().default(10001),
  updatedAt: updatedAt(),
});

/** Kreditoren-/Debitorennummer je Geschäftspartner (wird beim ersten Export fortlaufend vergeben). */
export const partnerAccounts = pgTable("partner_accounts", {
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  partnerOrgId: uuid("partner_org_id").notNull().references(() => organizations.id),
  kind: text("kind").notNull(), // creditor | debtor
  accountNo: integer("account_no").notNull(),
}, (t) => [primaryKey({ columns: [t.organizationId, t.partnerOrgId, t.kind] }), uniqueIndex("partner_account_no_uq").on(t.organizationId, t.kind, t.accountNo)]);

/** Exportprotokoll (DATEV, SEPA, E-Rechnung): was wurde wann von wem exportiert. */
export const exportBatches = pgTable("export_batches", {
  id: id(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // datev | sepa | xrechnung | excel
  periodFrom: date("period_from"),
  periodTo: date("period_to"),
  itemCount: integer("item_count").notNull().default(0),
  totalCents: cents("total_cents").notNull().default(0),
  fileName: text("file_name").notNull(),
  sha256: text("sha256").notNull(),
  createdById: uuid("created_by_id").notNull().references(() => users.id),
  createdAt: createdAt(),
});

// ---------------------------------------------------------------- Bauträger-Vertrieb (MaBV)
export const unitStatus = pgEnum("unit_status", ["available", "reserved", "sold"]);

/** Verkaufseinheit (Wohnung, Gewerbe, Stellplatz) eines Bauträgerprojekts mit Käufer und Kaufvertrag. */
export const salesUnits = pgTable("sales_units", {
  id: id(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  label: text("label").notNull(), // z. B. "WE 03"
  unitType: text("unit_type").notNull().default("wohnung"), // wohnung | gewerbe | stellplatz | sonstiges
  floor: text("floor"),
  areaM2: numeric("area_m2", { precision: 10, scale: 2 }),
  rooms: numeric("rooms", { precision: 4, scale: 1 }),
  listPriceCents: cents("list_price_cents"),
  status: unitStatus("status").notNull().default("available"),
  buyerName: text("buyer_name"),
  buyerEmail: text("buyer_email"),
  buyerAddress: text("buyer_address"),
  buyerIsConsumer: boolean("buyer_is_consumer").notNull().default(true),
  /** Kaufpreis laut notariellem Vertrag (inkl. Sonderwünsche, die Teil des Vertrags sind). */
  purchasePriceCents: cents("purchase_price_cents"),
  contractSignedOn: date("contract_signed_on"),
  notary: text("notary"),
  deedNo: text("deed_no"), // UR-Nr.
  /** MaBV § 3 Abs. 1 Nr. 2: Auflassungsvormerkung eingetragen am. */
  priorityNoticeOn: date("priority_notice_on"),
  /** § 650m Abs. 2 BGB: Sicherheit 5 % bei Verbrauchern (Einbehalt von der ersten Rate oder Bürgschaft). */
  consumerSecurity: text("consumer_security").notNull().default("withhold"), // withhold | guarantee | none
  note: text("note"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: createdAt(),
}, (t) => [index("sales_unit_project_idx").on(t.projectId), uniqueIndex("sales_unit_label_uq").on(t.projectId, t.label)]);

/** Bautenstand nach MaBV § 3 Abs. 2 je Projekt; mehrere Bauabschnitte werden zu höchstens 7 Raten gebündelt. */
export const mabvMilestones = pgTable("mabv_milestones", {
  id: id(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  code: text("code").notNull(),
  label: text("label").notNull(),
  shareBp: integer("share_bp").notNull(), // Anteil am Kaufpreis in Basispunkten (30 % = 3000)
  installmentNo: integer("installment_no").notNull(), // 1–7
  reachedOn: date("reached_on"),
  confirmedBy: text("confirmed_by"), // Bauleiter / Sachverständiger
  evidenceDocumentId: uuid("evidence_document_id"),
  sortOrder: integer("sort_order").notNull().default(0),
}, (t) => [uniqueIndex("mabv_ms_uq").on(t.projectId, t.code)]);

export const buyerInvoiceStatus = pgEnum("buyer_invoice_status", ["issued", "partially_paid", "paid", "cancelled"]);

/** Zahlungsaufforderung an einen Käufer (eine MaBV-Rate). Beträge festgeschrieben bei Erstellung. */
export const buyerPaymentRequests = pgTable("buyer_payment_requests", {
  id: id(),
  unitId: uuid("unit_id").notNull().references(() => salesUnits.id, { onDelete: "cascade" }),
  installmentNo: integer("installment_no").notNull(),
  number: text("number").notNull(),
  shareBp: integer("share_bp").notNull(),
  grossCents: cents("gross_cents").notNull(), // Rate laut Plan
  securityWithheldCents: cents("security_withheld_cents").notNull().default(0), // § 650m BGB
  amountCents: cents("amount_cents").notNull(), // angeforderter Betrag
  issuedOn: date("issued_on").notNull(),
  dueOn: date("due_on").notNull(),
  milestones: jsonb("milestones").$type<{ code: string; label: string; reachedOn: string }[]>().notNull().default([]),
  status: buyerInvoiceStatus("status").notNull().default("issued"),
  paidCents: cents("paid_cents").notNull().default(0),
  lastPaidOn: date("last_paid_on"),
  createdById: uuid("created_by_id").notNull().references(() => users.id),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("buyer_req_uq").on(t.unitId, t.installmentNo)]);
