/**
 * Demo- und Stammdaten. Alle Demodatensätze tragen is_demo = true und werden in der Oberfläche
 * als „Demodaten“ gekennzeichnet. Passwort aller Demo-Nutzer: siehe README (nur Entwicklung).
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import { eq, and, asc } from "drizzle-orm";
import { db, schema, pg } from "../src/db";
import { TRADE_CATEGORIES, GENERIC_QUESTIONS, DIN276, centroidForPostalCode, type CatalogQuestion, type CatalogRule } from "../src/db/catalog";
import { PERMISSIONS, type MemberRole } from "../src/lib/permissions";
import type { Actor } from "../src/lib/actor";
import { renumber, snapshotBoq } from "../src/modules/boq/service";
import { getOrCreateBid, saveBid, submitBid } from "../src/modules/bids/service";
import { awardBid, createChangeOrder, decideChangeOrder } from "../src/modules/contracts/service";
import { createProgressInvoice, updateInvoiceDraft, submitInvoice, decideInvoice, recordPayment } from "../src/modules/invoices/service";
import { inviteOrganization, createProject } from "../src/modules/tenders/service";
import { quantityFromPercent } from "../src/modules/invoices/calc";
import { createMabvPlan, issueInstallment, recordBuyerPayment, saveUnit, setMilestoneReached, setProjectPrerequisites } from "../src/modules/sales/service";
import { CERT_48B } from "../src/lib/labels";

export const DEMO_PASSWORD = "demo1234";

// Deterministischer Zufall für reproduzierbare Demodaten
let seed = 42;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const between = (a: number, b: number) => a + rnd() * (b - a);
const roundTo = (v: number, step: number) => Math.round(v / step) * step;

async function seedCatalog() {
  for (const [code, name, parent] of DIN276) await db.insert(schema.costGroups).values({ code, name, parentCode: parent ?? null }).onConflictDoNothing();
  for (const [key, description] of Object.entries(PERMISSIONS)) await db.insert(schema.permissions).values({ key, description }).onConflictDoNothing();

  const writeQuestions = async (tradeId: string, qs: CatalogQuestion[], rules: CatalogRule[] = []) => {
    for (const [i, q] of qs.entries()) {
      const [row] = await db.insert(schema.questionTemplates).values({
        tradeId, key: q.key, label: q.label, help: q.help ?? null, type: q.type, unit: q.unit ?? null, required: !!q.required,
        technicalSensitive: !!q.technical, minValue: q.min != null ? String(q.min) : null, maxValue: q.max != null ? String(q.max) : null, sortOrder: i,
      }).returning();
      if (q.options) await db.insert(schema.questionOptions).values(q.options.map(([value, label, help], j) => ({ questionId: row.id, value, label, help: help ?? null, sortOrder: j })));
      for (const [g, group] of (q.visibleIf ?? []).entries()) for (const c of group) {
        await db.insert(schema.conditionalRules).values({ questionId: row.id, groupNo: g, dependsOnKey: c.key, operator: c.op, value: (c.value ?? null) as never });
      }
    }
    for (const [i, r] of rules.entries()) {
      await db.insert(schema.boqGenerationRules).values({ tradeId, key: r.key, sectionTitle: r.section, shortText: r.short, longText: r.long ?? null, unit: r.unit, quantityExpr: r.qty, condition: r.when ?? [], textAppend: r.append ?? {}, isOptional: !!r.optional, sortOrder: i });
    }
  };

  for (const [ci, cat] of TRADE_CATEGORIES.entries()) {
    const [c] = await db.insert(schema.tradeCategories).values({ key: cat.key, name: cat.name, sortOrder: ci }).returning();
    for (const [ti, t] of cat.trades.entries()) {
      const [tr] = await db.insert(schema.trades).values({ categoryId: c.id, key: t.key, name: t.name, description: t.description ?? null, keywords: t.keywords ?? [], icon: t.icon ?? null, din276CostGroup: t.din ?? null, hasQuestionnaire: !!t.questions, sortOrder: ti }).returning();
      for (const [si, ch] of (t.children ?? []).entries()) {
        await db.insert(schema.trades).values({ categoryId: c.id, parentId: tr.id, key: ch.key, name: ch.name, keywords: ch.keywords ?? [], din276CostGroup: t.din ?? null, sortOrder: si });
      }
      if (t.questions) await writeQuestions(tr.id, t.questions, t.rules);
    }
  }
  const [gc] = await db.insert(schema.tradeCategories).values({ key: "_system", name: "System", sortOrder: 99 }).returning();
  const [generic] = await db.insert(schema.trades).values({ categoryId: gc.id, key: "_generic", name: "Allgemeiner Fragenkatalog", hasQuestionnaire: true, active: false }).returning();
  await writeQuestions(generic.id, GENERIC_QUESTIONS, [
    { key: "scope", section: "Leistungen", short: "Leistung gemäß Beschreibung des Auftraggebers", unit: "psch", qty: "1", append: { scope_text: { "*": "{value}" } } },
  ]);
}

const tradeId = async (key: string) => (await db.query.trades.findFirst({ where: eq(schema.trades.key, key) }))!.id;

async function user(email: string, name: string, orgId: string, role: MemberRole, admin = false) {
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const [u] = await db.insert(schema.users).values({ email, name, passwordHash: hash, isDemo: true, isPlatformAdmin: admin }).returning();
  await db.insert(schema.organizationMembers).values({ organizationId: orgId, userId: u.id, role });
  return { userId: u.id, orgId, role } satisfies Actor;
}

type OrgSeed = { name: string; slug: string; kind: "client" | "contractor" | "both" | "bank" | "platform"; city: string; postalCode: string; street?: string; trades?: string[]; employees?: number; radius?: number; min?: number; max?: number; verified?: boolean; legalForm?: string; desc?: string; clientType?: typeof schema.clientType.enumValues[number] };
async function org(o: OrgSeed) {
  const c = centroidForPostalCode(o.postalCode);
  const [row] = await db.insert(schema.organizations).values({
    name: o.name, slug: o.slug, kind: o.kind, clientType: o.clientType ?? null, city: o.city, postalCode: o.postalCode, street: o.street ?? (o.kind === "contractor" || o.kind === "both" ? `Gewerbestraße ${o.slug.length + 3}` : null), legalForm: o.legalForm ?? "GmbH",
    lat: c ? String(c[0] + between(-0.05, 0.05)) : null, lng: c ? String(c[1] + between(-0.05, 0.05)) : null, employeeCount: o.employees ?? null, serviceRadiusKm: o.radius ?? null,
    minOrderCents: o.min ?? null, maxOrderCents: o.max ?? null, verification: o.verified ? "verified" : "unverified", description: o.desc ?? null,
    vatId: `DE${Math.floor(100000000 + rnd() * 899999999)}`, iban: "DE02 1203 0000 0000 2020 51", bic: "BYLADEM1001", isDemo: true, availableFrom: "2026-01-01",
    email: `rechnung@${o.slug}.demo.bau`, phone: `0${o.postalCode.slice(0, 3)} ${String(Math.floor(100000 + rnd() * 899999))}`,
  }).returning();
  for (const t of o.trades ?? []) await db.insert(schema.organizationTrades).values({ organizationId: row.id, tradeId: await tradeId(t) });
  if (o.kind === "contractor" || o.kind === "both") {
    await db.insert(schema.certifications).values([
      { organizationId: row.id, kind: "Versicherung", title: "Betriebshaftpflicht 5 Mio. €", validUntil: "2027-12-31", verified: !!o.verified },
      { organizationId: row.id, kind: "Qualifikation", title: "Eintragung Handwerksrolle", verified: !!o.verified },
      // Bauabzugsteuer: nur geprüfte Betriebe haben eine (Demo-)Freistellungsbescheinigung – die anderen zeigen den Hinweis auf 15 % Einbehalt
      ...(o.verified ? [{ organizationId: row.id, kind: CERT_48B, title: `Sicherheitsnr. DEMO-${o.slug.slice(0, 6).toUpperCase()}`, validUntil: "2027-06-30", verified: false }] : []),
    ]);
    await db.insert(schema.referenceProjects).values([
      { organizationId: row.id, title: "Mehrfamilienhaus, 24 WE", city: o.city, year: 2025, volumeCents: Math.round(between(80000, 400000)) * 100 },
      { organizationId: row.id, title: "Bürogebäude Umbau", city: o.city, year: 2024, volumeCents: Math.round(between(50000, 250000)) * 100 },
    ]);
  }
  return row;
}

type ItemTpl = [section: string, short: string, unit: string, qMin: number, qMax: number, pMin: number, pMax: number, long?: string];

async function tenderWithBoq(client: Actor, projectId: string, trade: string, title: string, items: { section: string; short: string; long?: string; unit: string; qty: number; est: number; type?: string }[], opts: { status?: "draft" | "published"; visibility?: "public" | "invited" | "mixed"; deadlineDays?: number; retentionBp?: number; description?: string } = {}) {
  const n = (await db.select().from(schema.tenders).where(eq(schema.tenders.organizationId, client.orgId))).length + 1;
  const [t] = await db.insert(schema.tenders).values({
    organizationId: client.orgId, projectId, tradeId: await tradeId(trade), number: `A-2026-${String(n).padStart(4, "0")}`, title, description: opts.description ?? null,
    status: opts.status ?? "published", visibility: opts.visibility ?? "public", contractType: "unit_price", contractBasis: "VOB/B (vom Auftraggeber gewählt)",
    paymentTermsDays: 30, progressPayments: true, retentionBp: opts.retentionBp ?? 500, warrantyMonths: 60, discountBp: 200, discountDays: 14,
    insuranceRequirements: "Nachweis Betriebshaftpflicht (mind. 3 Mio. € Personen-/Sachschäden)", qualificationRequirements: "Eintragung in die Handwerksrolle; Referenzen vergleichbarer Größe",
    termsConfirmedAt: new Date(), bidDeadline: new Date(Date.now() + (opts.deadlineDays ?? 14) * 86400000), executionStart: "2026-03-02", executionEnd: "2026-06-30",
    siteVisit: "Nach Vereinbarung, werktags 8–16 Uhr", completeness: 92, publishedAt: opts.status === "draft" ? null : new Date(), isDemo: true,
  }).returning();
  const [boq] = await db.insert(schema.billOfQuantities).values({ tenderId: t.id, organizationId: client.orgId, title }).returning();
  const sections = [...new Set(items.map((i) => i.section))];
  const sMap = new Map<string, string>();
  for (const [i, s] of sections.entries()) { const [r] = await db.insert(schema.billOfQuantitiesSections).values({ boqId: boq.id, ordinal: "00", title: s, sortOrder: i }).returning(); sMap.set(s, r.id); }
  const sorted = [...items].sort((a, b) => sections.indexOf(a.section) - sections.indexOf(b.section));
  for (let i = 0; i < sorted.length; i += 200) {
    await db.insert(schema.billOfQuantitiesItems).values(sorted.slice(i, i + 200).map((it, j) => ({
      boqId: boq.id, sectionId: sMap.get(it.section)!, ordinal: "00.000", shortText: it.short, longText: it.long ?? null, quantity: it.qty.toFixed(3), unit: it.unit,
      estUnitPriceCents: it.est, itemType: it.type ?? "normal", quantitySource: "confirmed" as const, sortOrder: i + j,
    })));
  }
  await db.transaction(async (tx) => { await renumber(tx, boq.id); if (opts.status !== "draft") await snapshotBoq(tx, boq.id, "Veröffentlichung", client.userId); });
  const est = items.filter((i) => (i.type ?? "normal") === "normal").reduce((a, i) => a + Math.round(i.qty * i.est), 0);
  await db.update(schema.tenders).set({ estimatedVolumeCents: est }).where(eq(schema.tenders.id, t.id));
  return t;
}

function expand(tpls: ItemTpl[], count: number, variants: string[]) {
  const out: { section: string; short: string; long?: string; unit: string; qty: number; est: number; type?: string }[] = [];
  let i = 0;
  while (out.length < count) {
    const [section, short, unit, qMin, qMax, pMin, pMax, long] = tpls[i % tpls.length];
    const v = variants[Math.floor(i / tpls.length) % variants.length];
    const qty = unit === "psch" ? 1 : roundTo(between(qMin, qMax), unit === "Stk" ? 1 : 0.5);
    out.push({ section: v ? `${section} ${v}` : section, short, long, unit, qty: Math.max(qty, unit === "Stk" ? 1 : 0.5), est: roundTo(between(pMin, pMax), 5) });
    i++;
  }
  return out;
}

function scaleTo(items: { qty: number; est: number; unit: string; type?: string }[], targetCents: number) {
  const raw = items.filter((i) => !i.type).reduce((a, i) => a + i.qty * i.est, 0);
  const f = targetCents / raw;
  for (const it of items) if (!it.type && it.unit !== "psch") it.qty = Math.max(1, roundTo(it.qty * f, it.unit === "Stk" || it.unit === "t" ? 1 : 0.5));
}

async function bid(contractor: Actor, tenderId: string, factor: [number, number], opts: { skip?: number[]; outlier?: number; discountBp?: number; notes?: string } = {}) {
  const b = await getOrCreateBid(contractor, tenderId);
  const boq = await db.query.billOfQuantities.findFirst({ where: eq(schema.billOfQuantities.tenderId, tenderId) });
  const items = await db.select().from(schema.billOfQuantitiesItems).where(eq(schema.billOfQuantitiesItems.boqId, boq!.id)).orderBy(asc(schema.billOfQuantitiesItems.sortOrder));
  const prices: Record<string, number | null> = {};
  items.forEach((it, idx) => {
    if (opts.skip?.includes(idx)) { prices[it.id] = null; return; }
    let f = between(factor[0], factor[1]);
    if (opts.outlier === idx) f = 0.45;
    prices[it.id] = roundTo((it.estUnitPriceCents ?? 1000) * f, 5);
  });
  await saveBid(contractor, b.id, { prices, discountBp: opts.discountBp ?? 0, cashDiscountBp: 200, cashDiscountDays: 14, validUntil: "2026-12-31", executionStart: "2026-03-02", executionEnd: "2026-06-30", notes: opts.notes ?? null });
  await submitBid(contractor, b.id);
  return b;
}

async function invoiceRun(contractor: Actor, contractId: string, pct: (ordinal: string, i: number) => number, period: [string, string]) {
  const inv = await createProgressInvoice(contractor, contractId, { servicePeriodStart: period[0], servicePeriodEnd: period[1] });
  const items = await db.select().from(schema.contractItems).where(eq(schema.contractItems.contractId, contractId)).orderBy(asc(schema.contractItems.sortOrder));
  const cumulative = Object.fromEntries(items.map((it, i) => [it.id, quantityFromPercent(it.quantity, pct(it.ordinal, i))]));
  await updateInvoiceDraft(contractor, inv.id, { cumulative, servicePeriodStart: period[0], servicePeriodEnd: period[1] });
  await submitInvoice(contractor, inv.id);
  return inv.id;
}

async function main() {
  console.log("Seed: Stammdaten …");
  await seedCatalog();

  console.log("Seed: Organisationen und Nutzer …");
  const platform = await org({ name: "Bauplattform Betrieb", slug: "plattform", kind: "platform", city: "Düsseldorf", postalCode: "40210" });
  await user("admin@demo.bau", "Plattform Admin", platform.id, "owner", true);

  const rheinwerk = await org({ name: "Rheinwerk Projektentwicklung GmbH", slug: "rheinwerk", kind: "client", clientType: "bautraeger", city: "Düsseldorf", postalCode: "40213", street: "Königsallee 1" });
  const anna = await user("anna.bauer@demo.bau", "Anna Bauer", rheinwerk.id, "owner");
  const markus = await user("markus.klein@demo.bau", "Markus Klein (Bauleitung)", rheinwerk.id, "site_manager");
  const sabine = await user("sabine.wolf@demo.bau", "Sabine Wolf (Kaufm. Projektleitung)", rheinwerk.id, "commercial");

  const bestand = await org({ name: "Ruhr Wohnen Bestand GmbH", slug: "ruhr-wohnen", kind: "client", clientType: "bestandshalter", city: "Essen", postalCode: "45127" });
  const jonas = await user("jonas.berg@demo.bau", "Jonas Berg", bestand.id, "owner");

  const C = async (o: OrgSeed, email: string, name: string) => ({ org: await org(o), actor: await user(email, name, (await db.query.organizations.findFirst({ where: eq(schema.organizations.slug, o.slug) }))!.id, "owner") });
  const schneider = await C({ name: "Trockenbau Schneider GmbH", slug: "trockenbau-schneider", kind: "contractor", city: "Neuss", postalCode: "41460", trades: ["trockenbau", "putz"], employees: 28, radius: 80, min: 1000000, max: 50000000, verified: true, desc: "Trockenbau, Akustik und Brandschutz für Wohn- und Gewerbebau am Niederrhein." }, "info@schneider.demo.bau", "Thomas Schneider");
  const kaya = await C({ name: "Innenausbau Kaya & Söhne", slug: "innenausbau-kaya", kind: "contractor", city: "Köln", postalCode: "50667", trades: ["trockenbau", "maler", "bodenbelag"], employees: 12, radius: 60, min: 500000, max: 15000000, verified: true, legalForm: "GbR" }, "kontakt@kaya.demo.bau", "Emre Kaya");
  const akustik = await C({ name: "Akustik & Ausbau West GmbH", slug: "akustik-west", kind: "contractor", city: "Duisburg", postalCode: "47051", trades: ["trockenbau"], employees: 45, radius: 120, min: 2500000, max: 200000000 }, "angebote@akustikwest.demo.bau", "Laura Peters");
  const hoffmann = await C({ name: "Malerbetrieb Hoffmann", slug: "maler-hoffmann", kind: "contractor", city: "Düsseldorf", postalCode: "40227", trades: ["maler", "putz", "waermedaemmung"], employees: 9, radius: 40, verified: true, legalForm: "e.K." }, "hoffmann@maler.demo.bau", "Peter Hoffmann");
  const brandt = await C({ name: "Elektro Brandt GmbH", slug: "elektro-brandt", kind: "contractor", city: "Essen", postalCode: "45128", trades: ["elektro", "photovoltaik"], employees: 22, radius: 70, verified: true }, "info@brandt.demo.bau", "Kerstin Brandt");
  const lux = await C({ name: "Lux Elektrotechnik", slug: "lux-elektro", kind: "contractor", city: "Düsseldorf", postalCode: "40211", trades: ["elektro"], employees: 6, radius: 30, legalForm: "e.K." }, "lux@elektro.demo.bau", "Marco Lux");
  const meyer = await C({ name: "Bau Meyer GmbH & Co. KG", slug: "bau-meyer", kind: "both", city: "Mönchengladbach", postalCode: "41061", trades: ["rohbau", "betonarbeiten", "mauerarbeiten", "erdarbeiten"], employees: 85, radius: 100, min: 10000000, verified: true, legalForm: "GmbH & Co. KG" }, "kalkulation@meyer.demo.bau", "Stefan Meyer");
  const boden = await C({ name: "Bodenwerk Krefeld", slug: "bodenwerk-krefeld", kind: "contractor", city: "Krefeld", postalCode: "47798", trades: ["bodenbelag", "parkett", "estrich"], employees: 14, radius: 60 }, "info@bodenwerk.demo.bau", "Nina Albers");
  const hsk = await C({ name: "HSK Haustechnik GmbH", slug: "hsk-haustechnik", kind: "contractor", city: "Essen", postalCode: "45130", trades: ["sanitaer", "heizung", "lueftung"], employees: 31, radius: 80, verified: true }, "service@hsk.demo.bau", "Ralf Stein");

  const bank = await org({ name: "Musterbank Rhein AG (Demo)", slug: "musterbank", kind: "bank", city: "Düsseldorf", postalCode: "40212", legalForm: "AG" });
  await user("kredit@musterbank.demo.bau", "Julia Hartmann (Baufinanzierung)", bank.id, "owner");

  // ------------------------------------------------------------------ Projekt 3: Einzelauftrag Trockenbau
  console.log("Seed: Projekt 3 – Einzelauftrag Trockenbau …");
  const p3 = await createProject(anna, { name: "Büroumbau Kaiserswerther Straße", projectKind: "umbau", propertyType: "buerogebaeude", street: "Kaiserswerther Str. 115", postalCode: "40474", city: "Düsseldorf", units: 1, description: "Umbau von 2 Büroetagen (ca. 1.150 m²) zu Open-Space-Flächen mit Besprechungsräumen.", budgetCents: 8000000, startDate: "2026-03-02", endDate: "2026-05-29", isDemo: true });
  await db.update(schema.projects).set({ isDemo: true }).where(eq(schema.projects.id, p3.id));
  const tbTpl: ItemTpl[] = [
    ["Trennwände", "Montagewand CW 75, doppelt beplankt GKB, Mineralwolle 60 mm", "m²", 20, 60, 5800, 6800],
    ["Trennwände", "Montagewand CW 100, doppelt beplankt GKF, EI 30", "m²", 8, 30, 7200, 8400, "Feuerwiderstand EI 30 nach Brandschutzkonzept, Nachweis beifügen."],
    ["Trennwände", "Wandanschluss gleitend an Rohdecke", "m", 10, 40, 900, 1400],
    ["Trennwände", "Türöffnung mit UA-Profil 75 mm, lichte Höhe 2.135 mm", "Stk", 1, 4, 14500, 19500],
    ["Trennwände", "Eckausbildung mit Kantenschutzprofil", "m", 5, 25, 450, 750],
    ["Abgehängte Decken", "Gipsplattendecke abgehängt, Abhängehöhe 30 cm", "m²", 20, 70, 4600, 5600],
    ["Abgehängte Decken", "Akustikdecke gelocht, Rundlochung 8/18", "m²", 10, 40, 7400, 8800],
    ["Abgehängte Decken", "Revisionsöffnung 400 × 400 mm", "Stk", 1, 6, 6500, 9500],
    ["Abgehängte Decken", "Aussparung für Einbauleuchte", "Stk", 4, 16, 1200, 2000],
    ["Vorsatzschalen", "Vorsatzschale CW 50, einfach beplankt GKBI", "m²", 5, 25, 4200, 5200],
    ["Oberflächen", "Verspachtelung Q2 Wandflächen", "m²", 40, 120, 450, 750],
    ["Oberflächen", "Verspachtelung Q3 Deckenflächen", "m²", 20, 70, 750, 1100],
  ];
  const tbItems = expand(tbTpl, 147, ["– 3. OG Nord", "– 3. OG Süd", "– 4. OG Nord", "– 4. OG Süd", "– Treppenhauskern", "– Besprechungszonen", "– Sanitärkern", "– Teeküchen", "– Archiv", "– Serverraum", "– Empfang", "– Flure", "– Nebenräume"]);
  tbItems.unshift({ section: "Baustelleneinrichtung", short: "Baustelleneinrichtung Trockenbau", unit: "psch", qty: 1, est: 250000 });
  tbItems.push({ section: "Stundenlohnarbeiten", short: "Facharbeiter Trockenbau (Bedarfsposition)", unit: "h", qty: 20, est: 5800, type: "contingency" });
  tbItems.push({ section: "Stundenlohnarbeiten", short: "Helfer (Bedarfsposition)", unit: "h", qty: 20, est: 4200, type: "contingency" });
  // Skalierung auf ca. 75.000 € netto
  const raw = tbItems.filter((i) => !i.type).reduce((a, i) => a + i.qty * i.est, 0);
  const scale = 7500000 / raw;
  for (const it of tbItems) if (!it.type && it.unit !== "psch") it.qty = Math.max(1, roundTo(it.qty * scale, it.unit === "Stk" ? 1 : 0.5));
  const t3 = await tenderWithBoq(anna, p3.id, "trockenbau", "Trockenbauarbeiten – Büroumbau Kaiserswerther Straße", tbItems, { visibility: "mixed", description: "Trennwände, abgehängte Decken und Vorsatzschalen für den Umbau zweier Büroetagen. Arbeiten im laufenden Betrieb der übrigen Etagen." });
  await db.insert(schema.projectBudgets).values({ projectId: p3.id, tradeId: await tradeId("trockenbau"), costGroupCode: "342", label: "Trockenbau", originalCents: 8000000, currentCents: 8000000, expectedChangeCents: 0 });
  for (const c of [schneider, kaya, akustik]) await inviteOrganization(anna, t3.id, c.org.id, "recommended", 80);
  const bA = await bid(schneider.actor, t3.id, [0.94, 1.02], { discountBp: 200, notes: "Ausführung mit eigenem Personal, 2 Kolonnen." });
  await bid(kaya.actor, t3.id, [0.9, 1.06], { skip: [17, 64], notes: "Positionen 01.018 und 05.003 nicht im Leistungsumfang." });
  await bid(akustik.actor, t3.id, [1.02, 1.12], { outlier: 30 });
  const k3 = await awardBid(anna, bA.id, { awardNote: "Wirtschaftlichstes vollständiges Angebot; Referenzen und Verfügbarkeit geprüft. Angebot Kaya unvollständig (2 Positionen fehlen)." });
  const tbItemsC = await db.select().from(schema.contractItems).where(eq(schema.contractItems.contractId, k3.id)).orderBy(asc(schema.contractItems.sortOrder));
  const co3 = await createChangeOrder(schneider.actor, k3.id, { title: "Zusätzliche Akustikabsorber Besprechungsraum 4.12", description: "Wandabsorber 1.200 × 600 mm, Klasse A, auf Wunsch des Nutzers.", reason: "Nutzeranforderung nach Bemusterung (Planänderung vom 12.03.)", affectedContractItemId: tbItemsC[7].id, unit: "Stk", quantity: "12", unitPriceCents: 18500, scheduleImpactDays: 2 });
  await decideChangeOrder(anna, co3.id, true, "Genehmigt gemäß Nutzerwunsch, Mehrkosten im Budget.");
  await createChangeOrder(schneider.actor, k3.id, { title: "Mehrmenge Brandschutzwand Treppenhaus", description: "Zusätzliche EI-30-Wand im Treppenhauskern laut neuem Brandschutzplan.", reason: "Änderung Brandschutzkonzept Rev. C", unit: "m²", quantity: "18.5", unitPriceCents: 7900, scheduleImpactDays: 1 });
  const inv1 = await invoiceRun(schneider.actor, k3.id, (o) => (o.startsWith("01") ? 100 : o.startsWith("N") ? 0 : 40), ["2026-03-02", "2026-03-31"]);
  await decideInvoice(markus, inv1, "technical", "approved", { note: "Leistungsstand vor Ort geprüft." });
  await decideInvoice(sabine, inv1, "commercial", "approved");
  await decideInvoice(anna, inv1, "payment_release", "approved");
  const i1 = await db.query.invoices.findFirst({ where: eq(schema.invoices.id, inv1) });
  await recordPayment(anna, inv1, { amountCents: i1!.payableCents, paidOn: "2026-04-14", reference: i1!.number! });
  const inv2 = await invoiceRun(schneider.actor, k3.id, (o) => (o.startsWith("01") ? 100 : o.startsWith("N") ? 100 : 75), ["2026-04-01", "2026-04-30"]);
  await decideInvoice(markus, inv2, "technical", "approved", { note: "Aufmaß 4. OG bestätigt." });
  await db.insert(schema.progressReports).values([{ projectId: p3.id, contractId: k3.id, percentComplete: 40, reportedAt: "2026-03-31" }, { projectId: p3.id, contractId: k3.id, percentComplete: 75, reportedAt: "2026-04-30" }]);

  // ------------------------------------------------------------------ Projekt 1: Neubau MFH Düsseldorf
  console.log("Seed: Projekt 1 – Neubau MFH Düsseldorf …");
  const p1 = await createProject(anna, { name: "Neubau MFH Rheinblick", projectKind: "neubau", propertyType: "mehrfamilienhaus", street: "Am Rheinblick 7", postalCode: "40545", city: "Düsseldorf", units: 13, grossFloorAreaM2: "1450", description: "Neubau eines Mehrfamilienhauses mit 13 Wohneinheiten (ca. 1.000 m² Wohnfläche), Tiefgarage, KfW-Effizienzhaus 40.", budgetCents: 320000000, startDate: "2026-02-01", endDate: "2027-08-31", architectName: "Architekturbüro Lindner (Demo)", isDemo: true });
  await db.update(schema.projects).set({ isDemo: true }).where(eq(schema.projects.id, p1.id));
  const budget15: [string, string, number][] = [
    ["baustelleneinrichtung", "390", 6500000], ["erdarbeiten", "310", 14000000], ["rohbau", "330", 98000000], ["zimmerer", "360", 6000000], ["dachdecker", "363", 9500000],
    ["fensterbau", "334", 21000000], ["waermedaemmung", "335", 17500000], ["trockenbau", "342", 9000000], ["estrich", "352", 7800000], ["fliesen", "352", 8500000],
    ["bodenbelag", "352", 9200000], ["maler", "345", 7400000], ["elektro", "440", 24000000], ["sanitaer", "410", 21000000], ["heizung", "420", 18600000],
  ];
  for (const [k, cg, cents] of budget15) {
    const t = await db.query.trades.findFirst({ where: eq(schema.trades.key, k) });
    await db.insert(schema.projectBudgets).values({ projectId: p1.id, tradeId: t!.id, costGroupCode: cg, label: t!.name, originalCents: cents, currentCents: cents, expectedChangeCents: k === "rohbau" ? 1500000 : 0 });
  }
  const rohTpl: ItemTpl[] = [
    ["Erd- und Gründungsarbeiten", "Sauberkeitsschicht C8/10, d = 5 cm", "m²", 300, 450, 900, 1300],
    ["Erd- und Gründungsarbeiten", "Bodenplatte WU-Beton C30/37, d = 30 cm", "m³", 80, 140, 21000, 26000],
    ["Erd- und Gründungsarbeiten", "Perimeterdämmung XPS 120 mm", "m²", 250, 420, 3200, 4200],
    ["Stahlbetonarbeiten", "Ortbetonwände C25/30, d = 25 cm", "m³", 40, 90, 23000, 29000],
    ["Stahlbetonarbeiten", "Stahlbetondecke C25/30, d = 22 cm", "m³", 60, 120, 19000, 24000],
    ["Stahlbetonarbeiten", "Schalung Decken", "m²", 250, 450, 3800, 5200],
    ["Stahlbetonarbeiten", "Schalung Wände, beidseitig", "m²", 200, 380, 4400, 5800],
    ["Stahlbetonarbeiten", "Betonstahl B500B liefern, schneiden, biegen, verlegen", "t", 12, 30, 165000, 195000],
    ["Mauerarbeiten", "Kalksandstein-Mauerwerk 17,5 cm, KS 20-2,0", "m²", 250, 520, 6200, 7800],
    ["Mauerarbeiten", "Kalksandstein-Mauerwerk 11,5 cm", "m²", 120, 300, 4800, 6000],
    ["Mauerarbeiten", "Stürze vorgefertigt", "Stk", 15, 50, 4500, 7500],
    ["Treppen und Balkone", "Fertigteiltreppe Stahlbeton, gerade", "Stk", 1, 4, 280000, 360000],
    ["Treppen und Balkone", "Balkonplatte mit Isokorb", "Stk", 2, 6, 210000, 280000],
  ];
  const rohItems = expand(rohTpl, 220, ["– Tiefgarage", "– EG", "– 1. OG", "– 2. OG", "– 3. OG", "– Staffelgeschoss", "– Haus A", "– Haus B", "– Aufzugsschacht", "– Treppenhaus", "– Außenwände", "– Innenwände", "– Nebenanlagen", "– Müllraum", "– Technik", "– Keller", "– Fahrradraum"]);
  scaleTo(rohItems, 90000000);
  rohItems.unshift({ section: "Baustelleneinrichtung", short: "Baustelleneinrichtung Rohbau inkl. Turmdrehkran", unit: "psch", qty: 1, est: 4800000 });
  const t1 = await tenderWithBoq(anna, p1.id, "rohbau", "Rohbauarbeiten – Neubau MFH Rheinblick", rohItems, { visibility: "invited" });
  await inviteOrganization(anna, t1.id, meyer.org.id, "network", 90);
  const bRoh = await bid(meyer.actor, t1.id, [0.92, 1.0], { discountBp: 150 });
  const k1 = await awardBid(anna, bRoh.id, { awardNote: "Einziges vollständiges Angebot im Budgetrahmen; langjährige Zusammenarbeit." });
  const rInv1 = await invoiceRun(meyer.actor, k1.id, (o) => (o.startsWith("01") ? 100 : 25), ["2026-02-01", "2026-03-31"]);
  await decideInvoice(markus, rInv1, "technical", "approved"); await decideInvoice(sabine, rInv1, "commercial", "approved"); await decideInvoice(anna, rInv1, "payment_release", "approved");
  const r1 = await db.query.invoices.findFirst({ where: eq(schema.invoices.id, rInv1) });
  await recordPayment(anna, rInv1, { amountCents: r1!.payableCents, paidOn: "2026-04-20" });
  const rInv2 = await invoiceRun(meyer.actor, k1.id, (o) => (o.startsWith("01") ? 100 : 55), ["2026-04-01", "2026-05-31"]);
  await decideInvoice(markus, rInv2, "technical", "approved"); await decideInvoice(sabine, rInv2, "commercial", "approved");
  const coR = await createChangeOrder(meyer.actor, k1.id, { title: "Zusätzliche Wasserhaltung Baugrube", description: "Offene Wasserhaltung wegen erhöhtem Grundwasserstand.", reason: "Abweichung vom Bodengutachten", unit: "Wo", quantity: "6", unitPriceCents: 285000, scheduleImpactDays: 5 });
  await decideChangeOrder(anna, coR.id, true, "Geprüft durch Bodengutachter.");
  await createChangeOrder(meyer.actor, k1.id, { title: "Mehrstärke Bodenplatte Aufzugsunterfahrt", description: "Bodenplatte 40 statt 30 cm im Bereich der Aufzugsunterfahrt.", reason: "Statik Rev. 3", unit: "m³", quantity: "6.5", unitPriceCents: 24800 });
  await db.insert(schema.progressReports).values([{ projectId: p1.id, contractId: k1.id, percentComplete: 18, reportedAt: "2026-03-31" }, { projectId: p1.id, contractId: k1.id, percentComplete: 34, reportedAt: "2026-05-31" }]);

  const elTpl: ItemTpl[] = [
    ["Installation", "Schalter-/Steckdosenkombination inkl. Leitung", "Stk", 30, 70, 6500, 9500],
    ["Installation", "Deckenauslass Licht inkl. Leitung", "Stk", 8, 20, 5500, 7500],
    ["Installation", "Herdanschluss 400 V", "Stk", 1, 1, 14000, 19000],
    ["Verteilungen", "Unterverteilung 3-reihig, bestückt", "Stk", 1, 1, 85000, 110000],
    ["Multimedia", "Datendose Cat. 7 inkl. Leitung", "Stk", 3, 8, 9500, 13500],
    ["Sicherheit", "Rauchwarnmelder", "Stk", 4, 6, 4500, 6500],
  ];
  const elItems = expand(elTpl, 84, ["– WE 01", "– WE 02", "– WE 03", "– WE 04", "– WE 05", "– WE 06", "– WE 07", "– WE 08", "– WE 09", "– WE 10", "– WE 11", "– WE 12", "– WE 13", "– Allgemein"]);
  scaleTo(elItems, 23000000);
  const t1e = await tenderWithBoq(anna, p1.id, "elektro", "Elektroinstallation – Neubau MFH Rheinblick", elItems, { visibility: "public", deadlineDays: 10 });
  await bid(brandt.actor, t1e.id, [0.95, 1.08]);
  await bid(lux.actor, t1e.id, [0.85, 1.0], { skip: [5, 40, 41] });
  const tbP1 = expand(tbTpl, 64, ["– Haus A", "– Haus B", "– Treppenhaus", "– Tiefgarage", "– Bäder"]);
  const t1t = await tenderWithBoq(anna, p1.id, "trockenbau", "Trockenbau – Neubau MFH Rheinblick", tbP1, { visibility: "public", deadlineDays: 21 });
  await inviteOrganization(anna, t1t.id, schneider.org.id, "network", 92);
  const fenItems = expand([["Fenster", "Kunststofffenster 3-fach verglast, 1,23 × 1,48 m", "Stk", 4, 12, 78000, 98000], ["Fenster", "Balkontür 3-fach verglast", "Stk", 1, 2, 125000, 155000], ["Rollläden", "Rollladen elektrisch", "Stk", 4, 12, 42000, 56000]], 40, ["– EG", "– 1. OG", "– 2. OG", "– 3. OG", "– Staffel"]);
  await tenderWithBoq(anna, p1.id, "fensterbau", "Fensterbauarbeiten – Neubau MFH Rheinblick", fenItems, { status: "draft" });

  const [fac] = await db.insert(schema.financingFacilities).values({ projectId: p1.id, bankOrgId: bank.id, name: "Bauträgerfinanzierung MFH Rheinblick", equityCents: 96000000, loanCents: 256000000, drawnCents: 0, bankAccessGranted: true }).returning();
  const approvedR1 = await db.query.invoices.findFirst({ where: eq(schema.invoices.id, rInv1) });
  const [dd] = await db.insert(schema.drawdownRequests).values({ facilityId: fac.id, number: 1, status: "paid_out", amountCents: approvedR1!.grossCents, note: "1. Mittelabruf: Rohbau 1. Abschlag", submittedAt: new Date("2026-04-10") }).returning();
  await db.insert(schema.drawdownItems).values({ drawdownId: dd.id, invoiceId: rInv1, amountCents: approvedR1!.grossCents });
  await db.update(schema.financingFacilities).set({ drawnCents: approvedR1!.grossCents }).where(eq(schema.financingFacilities.id, fac.id));
  await db.insert(schema.projectMembers).values({ projectId: p1.id, organizationId: bank.id, role: "bank" });

  // ------------------------------------------------------------------ Projekt 2: Kernsanierung MFH Essen
  console.log("Seed: Projekt 2 – Kernsanierung MFH Essen …");
  const p2 = await createProject(jonas, { name: "Kernsanierung Rüttenscheider Höfe", projectKind: "kernsanierung", propertyType: "mehrfamilienhaus", street: "Rüttenscheider Str. 210", postalCode: "45131", city: "Essen", units: 14, description: "Kernsanierung eines Bestands-MFH (Baujahr 1962) mit 14 Wohnungen in Abschnitten; Wohnungen teils bewohnt.", budgetCents: 115000000, startDate: "2026-04-01", endDate: "2026-12-18", isDemo: true });
  await db.update(schema.projects).set({ isDemo: true }).where(eq(schema.projects.id, p2.id));
  for (const [k, cents] of [["elektro", 28000000], ["bodenbelag", 9500000], ["maler", 7600000], ["sanitaer", 31000000], ["trockenbau", 6800000]] as const) {
    const t = await db.query.trades.findFirst({ where: eq(schema.trades.key, k) });
    await db.insert(schema.projectBudgets).values({ projectId: p2.id, tradeId: t!.id, label: t!.name, originalCents: cents, currentCents: cents, expectedChangeCents: 0 });
  }
  const bodItems = expand([["Vorarbeiten", "Altbelag aufnehmen und entsorgen", "m²", 55, 85, 900, 1400], ["Vorarbeiten", "Untergrund spachteln", "m²", 55, 85, 1100, 1600], ["Belag", "Vinyl-Designbelag Klebeware, Nutzungsklasse 33", "m²", 55, 85, 3800, 4800], ["Belag", "Sockelleiste MDF weiß", "m", 40, 70, 900, 1300]], 20, ["– WE 3", "– WE 5", "– WE 8", "– WE 11", "– WE 12"]);
  const t2b = await tenderWithBoq(jonas, p2.id, "bodenbelag", "Bodenbelagsarbeiten in 5 Wohnungen – Rüttenscheider Höfe", bodItems, { visibility: "public" });
  await bid(boden.actor, t2b.id, [0.95, 1.05]); await bid(kaya.actor, t2b.id, [0.9, 1.1]);
  const malItems = expand([["Treppenhaus", "Wandflächen Treppenhaus spachteln Q3 und streichen", "m²", 300, 420, 1800, 2400], ["Treppenhaus", "Geländer schleifen und lackieren", "m", 40, 60, 3500, 4800], ["Treppenhaus", "Deckenflächen streichen", "m²", 80, 120, 900, 1300]], 9, ["– EG–2. OG", "– 3.–5. OG", "– Keller"]);
  const t2m = await tenderWithBoq(jonas, p2.id, "maler", "Sanierung Treppenhaus – Malerarbeiten", malItems, { visibility: "public", deadlineDays: 7 });
  await bid(hoffmann.actor, t2m.id, [0.97, 1.05]);
  const t2e = await tenderWithBoq(jonas, p2.id, "elektro", "Elektrosanierung 14 Wohnungen – Rüttenscheider Höfe", expand(elTpl, 90, ["– WE 1", "– WE 2", "– WE 3", "– WE 4", "– WE 5", "– WE 6", "– WE 7", "– WE 8", "– WE 9", "– WE 10", "– WE 11", "– WE 12", "– WE 13", "– WE 14", "– Allgemein"]), { visibility: "mixed", deadlineDays: 12 });
  await inviteOrganization(jonas, t2e.id, brandt.org.id, "recommended", 88);
  await bid(brandt.actor, t2e.id, [0.98, 1.06]);

  // ------------------------------------------------------------------ Bauträger-Vertrieb (MaBV) und Buchhaltung
  console.log("Seed: Vertrieb MaBV und Buchhaltungseinstellungen …");
  await db.insert(schema.accountingSettings).values([
    { organizationId: rheinwerk.id, chartOfAccounts: "SKR03", consultantNo: 1234567, clientNo: 10001 },
    { organizationId: schneider.org.id, chartOfAccounts: "SKR03", consultantNo: 7654321, clientNo: 20001 },
  ]);
  await setProjectPrerequisites(anna, p1.id, { buildingPermitOn: "2026-01-15", encumbranceReleaseOn: "2026-01-20" });
  await createMabvPlan(anna, p1.id);
  const ms = await db.select().from(schema.mabvMilestones).where(eq(schema.mabvMilestones.projectId, p1.id));
  const reach = async (code: string, on: string) => setMilestoneReached(anna, ms.find((m) => m.code === code)!.id, on, "Markus Klein (Bauleitung)");
  await reach("erdarbeiten", "2026-02-20");
  await reach("rohbau", "2026-10-30");
  await reach("dach", "2026-11-20"); // Rate 3 noch nicht vollständig (Rohinstallationen offen)
  const buyers = ["Familie Schröder", "Dr. Katrin Vogel", "Ahmet und Selin Yilmaz", "Thomas Richter", "Maria Lehmann", "Jan und Lea Koch", "Wohnbau Invest GmbH", "Sophie Wagner", "Michael Becker"];
  for (let i = 1; i <= 13; i++) {
    const area = Math.round(between(58, 118) * 10) / 10;
    const price = Math.round((area * between(5600, 6400)) / 1000) * 100000; // auf volle 1.000 € gerundet
    const buyer = buyers[i - 1];
    const sold = i <= 9, reserved = i === 10 || i === 11;
    const company = buyer?.includes("GmbH");
    await saveUnit(anna, p1.id, null, {
      label: `WE ${String(i).padStart(2, "0")}`, unitType: "wohnung", floor: i <= 3 ? "EG" : i <= 6 ? "1. OG" : i <= 9 ? "2. OG" : i <= 12 ? "3. OG" : "Staffel",
      areaM2: String(area), rooms: String(area < 70 ? 2 : area < 95 ? 3 : 4), listPriceCents: price, status: sold ? "sold" : reserved ? "reserved" : "available",
      buyerName: sold ? buyer : reserved ? "Interessent (Reservierung)" : null, buyerEmail: sold ? `kaeufer${i}@demo.bau` : null,
      buyerAddress: sold ? `Musterweg ${i}, 40${200 + i} Düsseldorf` : null, buyerIsConsumer: !company, purchasePriceCents: sold ? price : null,
      contractSignedOn: sold ? `2026-0${i <= 6 ? 1 : 2}-${String(10 + i).padStart(2, "0")}` : null, notary: sold ? "Notar Dr. Hansen, Düsseldorf (Demo)" : null, deedNo: sold ? `${100 + i}/2026` : null,
      priorityNoticeOn: sold && i !== 9 ? "2026-02-25" : null, consumerSecurity: company ? "none" : i === 4 ? "guarantee" : "withhold", note: i === 2 ? "Sonderwunsch: bodentiefe Dusche (im Kaufpreis enthalten)" : null,
    });
  }
  await issueInstallment(anna, p1.id, 1, { issuedOn: "2026-03-02", dueDays: 14 });
  await issueInstallment(anna, p1.id, 2, { issuedOn: "2026-11-02", dueDays: 14 });
  const breqs = await db.select().from(schema.buyerPaymentRequests).orderBy(asc(schema.buyerPaymentRequests.number));
  for (const [i, r] of breqs.entries()) {
    if (r.installmentNo === 1) await recordBuyerPayment(anna, r.id, r.amountCents, "2026-03-13");
    else if (i % 3 === 0) await recordBuyerPayment(anna, r.id, r.amountCents, "2026-11-14");
    else if (i % 3 === 1) await recordBuyerPayment(anna, r.id, Math.round(r.amountCents / 2), "2026-11-16");
  }

  // Nummernkreise an manuell vergebene Demo-Nummern angleichen (sonst Kollision bei neuen Ausschreibungen)
  await pg`insert into number_sequences (organization_id, key, last_value)
    select organization_id, 'tender', max(substring(number from '[0-9]+$')::int) from tenders group by organization_id
    on conflict (organization_id, key) do update set last_value = greatest(number_sequences.last_value, excluded.last_value)`;
  const counts = await pg`select (select count(*) from boq_items) items, (select count(*) from tenders) tenders, (select count(*) from bids) bids, (select count(*) from invoices) invoices`;
  console.log("Seed fertig:", counts[0]);
  console.log(`Demo-Login: anna.bauer@demo.bau / ${DEMO_PASSWORD} (Auftraggeber), info@schneider.demo.bau (Handwerker), kredit@musterbank.demo.bau (Bank), admin@demo.bau (Admin)`);
  void and;
  await pg.end();
}

main().catch(async (e) => { console.error(e); await pg.end(); process.exit(1); });
