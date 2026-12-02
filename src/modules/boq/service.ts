import { and, asc, eq, inArray, max, sql } from "drizzle-orm";
import { db, schema, type Tx } from "@/db";
import { lineTotal, normalizeQty, sum, type Cents } from "@/lib/money";
import { invalid, notFound } from "@/lib/errors";
import type { GeneratedItem } from "@/modules/questionnaire/engine";

export type BoqItemRow = typeof schema.billOfQuantitiesItems.$inferSelect;

const pad = (n: number, w: number) => String(n).padStart(w, "0");

export async function loadBoq(boqId: string) {
  const boq = await db.query.billOfQuantities.findFirst({ where: eq(schema.billOfQuantities.id, boqId) });
  if (!boq) throw notFound("Leistungsverzeichnis nicht gefunden.");
  const sections = await db.select().from(schema.billOfQuantitiesSections).where(eq(schema.billOfQuantitiesSections.boqId, boqId)).orderBy(asc(schema.billOfQuantitiesSections.sortOrder));
  const items = await db.select().from(schema.billOfQuantitiesItems).where(eq(schema.billOfQuantitiesItems.boqId, boqId)).orderBy(asc(schema.billOfQuantitiesItems.sortOrder));
  return { boq, sections, items };
}

export function boqEstimateCents(items: Pick<BoqItemRow, "quantity" | "estUnitPriceCents" | "itemType">[]): Cents | null {
  const normal = items.filter((i) => i.itemType === "normal");
  if (!normal.length || normal.some((i) => i.estUnitPriceCents == null)) return null;
  return sum(normal.map((i) => lineTotal(i.quantity, i.estUnitPriceCents!)));
}

/** Massen-Update (eine Anweisung statt N), wichtig für LVs mit mehreren hundert Positionen. */
async function bulkUpdateItems(tx: Tx, rows: { id: string; ordinal: string; sortOrder: number; sectionId?: string | null }[], withSection = false) {
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    const values = sql.join(chunk.map((r) => sql`(${r.id}::uuid, ${r.ordinal}, ${r.sortOrder}::int, ${r.sectionId ?? null}::uuid)`), sql`, `);
    if (withSection) await tx.execute(sql`update boq_items as b set ordinal = v.ordinal, sort_order = v.sort, section_id = v.sid from (values ${values}) as v(id, ordinal, sort, sid) where b.id = v.id`);
    else await tx.execute(sql`update boq_items as b set ordinal = v.ordinal, sort_order = v.sort from (values ${values}) as v(id, ordinal, sort, sid) where b.id = v.id`);
  }
}

/** Ordnungszahlen neu vergeben: Titel 01, 02 …; Positionen 01.001, 01.002 … (Reihenfolge = sortOrder). */
export async function renumber(tx: Tx, boqId: string, override?: { id: string; sectionId: string | null }[]) {
  const sections = await tx.select().from(schema.billOfQuantitiesSections).where(eq(schema.billOfQuantitiesSections.boqId, boqId)).orderBy(asc(schema.billOfQuantitiesSections.sortOrder));
  const items = override ?? await tx.select({ id: schema.billOfQuantitiesItems.id, sectionId: schema.billOfQuantitiesItems.sectionId }).from(schema.billOfQuantitiesItems).where(eq(schema.billOfQuantitiesItems.boqId, boqId)).orderBy(asc(schema.billOfQuantitiesItems.sortOrder));
  const sectionNo = new Map<string, string>();
  for (const [i, s] of sections.entries()) {
    const ord = pad(i + 1, 2);
    sectionNo.set(s.id, ord);
    if (s.ordinal !== ord || s.sortOrder !== i) await tx.update(schema.billOfQuantitiesSections).set({ ordinal: ord, sortOrder: i }).where(eq(schema.billOfQuantitiesSections.id, s.id));
  }
  const counters = new Map<string, number>();
  const rows: { id: string; ordinal: string; sortOrder: number; sectionId: string | null }[] = [];
  // Positionen in Reihenfolge der Titel, innerhalb des Titels nach sortOrder; Positionen ohne Titel ans Ende ("99")
  for (const sid of [...sections.map((s) => s.id), null]) {
    for (const it of items.filter((x) => (x.sectionId ?? null) === sid || (sid === null && x.sectionId && !sectionNo.has(x.sectionId)))) {
      const prefix = sid ? sectionNo.get(sid)! : "99";
      const n = (counters.get(prefix) ?? 0) + 1;
      counters.set(prefix, n);
      rows.push({ id: it.id, ordinal: `${prefix}.${pad(n, 3)}`, sortOrder: rows.length, sectionId: sid });
    }
  }
  if (rows.length) await bulkUpdateItems(tx, rows, !!override);
}

export async function touchBoq(tx: Tx, boqId: string) {
  await tx.update(schema.billOfQuantities).set({ updatedAt: new Date() }).where(eq(schema.billOfQuantities.id, boqId));
}

/** Erzeugt aus generierten Positionen Titel und Positionen (an ein bestehendes LV angehängt). */
export async function appendGenerated(tx: Tx, boqId: string, generated: GeneratedItem[], tradePrefix?: string) {
  const existingSections = await tx.select().from(schema.billOfQuantitiesSections).where(eq(schema.billOfQuantitiesSections.boqId, boqId));
  const [{ m }] = await tx.select({ m: max(schema.billOfQuantitiesItems.sortOrder) }).from(schema.billOfQuantitiesItems).where(eq(schema.billOfQuantitiesItems.boqId, boqId));
  let sort = (m ?? -1) + 1;
  let sSort = existingSections.length;
  const byTitle = new Map(existingSections.map((s) => [s.title, s.id]));
  for (const g of generated) {
    const title = tradePrefix ? `${tradePrefix} – ${g.sectionTitle}` : g.sectionTitle;
    let sid = byTitle.get(title);
    if (!sid) {
      const [s] = await tx.insert(schema.billOfQuantitiesSections).values({ boqId, ordinal: "00", title, sortOrder: sSort++ }).returning();
      sid = s.id; byTitle.set(title, sid);
    }
    await tx.insert(schema.billOfQuantitiesItems).values({
      boqId, sectionId: sid, ordinal: "00.000", shortText: g.shortText, longText: g.longText || null,
      quantity: g.quantity ?? "0", unit: g.unit, itemType: g.isOptional ? "contingency" : "normal",
      quantitySource: g.quantity == null ? "unknown" : "estimated", generatedByRule: g.ruleKey, sortOrder: sort++,
    });
  }
  await renumber(tx, boqId);
  await touchBoq(tx, boqId);
}

export type ItemPatch = Partial<Pick<BoqItemRow, "shortText" | "longText" | "quantity" | "unit" | "estUnitPriceCents" | "itemType" | "materialRequirements" | "costGroupCode" | "comment" | "sectionId" | "quantitySource">>;

export async function assertBoqEditable(boqId: string, orgId: string) {
  const boq = await db.query.billOfQuantities.findFirst({ where: eq(schema.billOfQuantities.id, boqId) });
  if (!boq || boq.organizationId !== orgId) throw notFound("Leistungsverzeichnis nicht gefunden.");
  if (boq.tenderId) {
    const t = await db.query.tenders.findFirst({ where: eq(schema.tenders.id, boq.tenderId) });
    if (t && t.status !== "draft") throw invalid("Das LV einer veröffentlichten Ausschreibung kann nicht mehr geändert werden. Bitte als Änderung/Nachtrag erfassen.");
  }
  return boq;
}

export async function updateItem(boqId: string, itemId: string, patch: ItemPatch) {
  if (patch.quantity != null) {
    if (!/^-?\d+(\.\d+)?$/.test(patch.quantity)) throw invalid("Ungültige Menge.");
    if (Number(patch.quantity) < 0) throw invalid("Menge darf nicht negativ sein.");
    patch.quantity = normalizeQty(patch.quantity);
    patch.quantitySource ??= "confirmed";
  }
  if (patch.estUnitPriceCents != null && (!Number.isSafeInteger(patch.estUnitPriceCents) || patch.estUnitPriceCents < 0)) throw invalid("Ungültiger Einheitspreis.");
  if (patch.shortText != null && !patch.shortText.trim()) throw invalid("Kurztext darf nicht leer sein.");
  await db.transaction(async (tx) => {
    const r = await tx.update(schema.billOfQuantitiesItems).set(patch).where(and(eq(schema.billOfQuantitiesItems.id, itemId), eq(schema.billOfQuantitiesItems.boqId, boqId))).returning({ id: schema.billOfQuantitiesItems.id });
    if (!r.length) throw notFound("Position nicht gefunden.");
    if (patch.sectionId !== undefined) await renumber(tx, boqId);
    await touchBoq(tx, boqId);
  });
}

export async function addItem(boqId: string, afterItemId: string | null, sectionId: string | null) {
  return db.transaction(async (tx) => {
    let sortOrder: number;
    if (afterItemId) {
      const after = await tx.query.billOfQuantitiesItems.findFirst({ where: and(eq(schema.billOfQuantitiesItems.id, afterItemId), eq(schema.billOfQuantitiesItems.boqId, boqId)) });
      if (!after) throw notFound();
      sectionId = after.sectionId;
      await tx.update(schema.billOfQuantitiesItems).set({ sortOrder: sql`${schema.billOfQuantitiesItems.sortOrder} + 1` })
        .where(and(eq(schema.billOfQuantitiesItems.boqId, boqId), sql`${schema.billOfQuantitiesItems.sortOrder} > ${after.sortOrder}`));
      sortOrder = after.sortOrder + 1;
    } else {
      const [{ m }] = await tx.select({ m: max(schema.billOfQuantitiesItems.sortOrder) }).from(schema.billOfQuantitiesItems).where(eq(schema.billOfQuantitiesItems.boqId, boqId));
      sortOrder = (m ?? -1) + 1;
    }
    const [item] = await tx.insert(schema.billOfQuantitiesItems).values({ boqId, sectionId, ordinal: "00.000", shortText: "Neue Position", quantity: "0", unit: "Stk", sortOrder }).returning();
    await renumber(tx, boqId);
    await touchBoq(tx, boqId);
    return item.id;
  });
}

export async function duplicateItems(boqId: string, itemIds: string[]) {
  if (!itemIds.length) return;
  await db.transaction(async (tx) => {
    const items = await tx.select().from(schema.billOfQuantitiesItems).where(and(eq(schema.billOfQuantitiesItems.boqId, boqId), inArray(schema.billOfQuantitiesItems.id, itemIds))).orderBy(asc(schema.billOfQuantitiesItems.sortOrder));
    for (const it of items.reverse()) {
      await tx.update(schema.billOfQuantitiesItems).set({ sortOrder: sql`${schema.billOfQuantitiesItems.sortOrder} + 1` })
        .where(and(eq(schema.billOfQuantitiesItems.boqId, boqId), sql`${schema.billOfQuantitiesItems.sortOrder} > ${it.sortOrder}`));
      const { id: _id, ...rest } = it;
      await tx.insert(schema.billOfQuantitiesItems).values({ ...rest, sortOrder: it.sortOrder + 1, generatedByRule: null });
    }
    await renumber(tx, boqId);
    await touchBoq(tx, boqId);
  });
}

export async function deleteItems(boqId: string, itemIds: string[]) {
  if (!itemIds.length) return;
  await db.transaction(async (tx) => {
    await tx.delete(schema.billOfQuantitiesItems).where(and(eq(schema.billOfQuantitiesItems.boqId, boqId), inArray(schema.billOfQuantitiesItems.id, itemIds)));
    await renumber(tx, boqId);
    await touchBoq(tx, boqId);
  });
}

/** Verschiebt Positionen (Mehrfachauswahl) an die Stelle vor `beforeItemId` (null = ans Ende des Titels `sectionId`). */
export async function moveItems(boqId: string, itemIds: string[], beforeItemId: string | null, sectionId: string | null) {
  await db.transaction(async (tx) => {
    const all = await tx.select().from(schema.billOfQuantitiesItems).where(eq(schema.billOfQuantitiesItems.boqId, boqId)).orderBy(asc(schema.billOfQuantitiesItems.sortOrder));
    const moving = all.filter((i) => itemIds.includes(i.id));
    const rest = all.filter((i) => !itemIds.includes(i.id));
    let idx = beforeItemId ? rest.findIndex((i) => i.id === beforeItemId) : -1;
    let targetSection = sectionId;
    if (idx >= 0) targetSection = rest[idx].sectionId;
    else {
      const lastInSection = rest.map((r, i) => [r, i] as const).filter(([r]) => r.sectionId === sectionId).pop();
      idx = lastInSection ? lastInSection[1] + 1 : rest.length;
    }
    const ordered = [...rest.slice(0, idx), ...moving, ...rest.slice(idx)];
    await renumber(tx, boqId, ordered.map((it) => ({ id: it.id, sectionId: moving.includes(it) ? targetSection : it.sectionId })));
    await touchBoq(tx, boqId);
  });
}

export async function addSection(boqId: string, title: string) {
  if (!title.trim()) throw invalid("Titel darf nicht leer sein.");
  return db.transaction(async (tx) => {
    const n = (await tx.select().from(schema.billOfQuantitiesSections).where(eq(schema.billOfQuantitiesSections.boqId, boqId))).length;
    const [s] = await tx.insert(schema.billOfQuantitiesSections).values({ boqId, ordinal: "00", title: title.trim(), sortOrder: n }).returning();
    await renumber(tx, boqId);
    await touchBoq(tx, boqId);
    return s.id;
  });
}

export async function renameSection(boqId: string, sectionId: string, title: string) {
  if (!title.trim()) throw invalid("Titel darf nicht leer sein.");
  await db.update(schema.billOfQuantitiesSections).set({ title: title.trim() }).where(and(eq(schema.billOfQuantitiesSections.id, sectionId), eq(schema.billOfQuantitiesSections.boqId, boqId)));
}

export async function deleteSection(boqId: string, sectionId: string) {
  await db.transaction(async (tx) => {
    await tx.delete(schema.billOfQuantitiesItems).where(and(eq(schema.billOfQuantitiesItems.boqId, boqId), eq(schema.billOfQuantitiesItems.sectionId, sectionId)));
    await tx.delete(schema.billOfQuantitiesSections).where(and(eq(schema.billOfQuantitiesSections.id, sectionId), eq(schema.billOfQuantitiesSections.boqId, boqId)));
    await renumber(tx, boqId);
    await touchBoq(tx, boqId);
  });
}

/** Snapshot für Versionshistorie (bei Veröffentlichung und auf Wunsch). */
export async function snapshotBoq(tx: Tx, boqId: string, reason: string, userId: string | null) {
  const sections = await tx.select().from(schema.billOfQuantitiesSections).where(eq(schema.billOfQuantitiesSections.boqId, boqId)).orderBy(asc(schema.billOfQuantitiesSections.sortOrder));
  const items = await tx.select().from(schema.billOfQuantitiesItems).where(eq(schema.billOfQuantitiesItems.boqId, boqId)).orderBy(asc(schema.billOfQuantitiesItems.sortOrder));
  const [{ m }] = await tx.select({ m: max(schema.billOfQuantitiesVersions.version) }).from(schema.billOfQuantitiesVersions).where(eq(schema.billOfQuantitiesVersions.boqId, boqId));
  const version = (m ?? 0) + 1;
  await tx.insert(schema.billOfQuantitiesVersions).values({ boqId, version, reason, snapshot: { sections, items }, createdById: userId });
  await tx.update(schema.billOfQuantities).set({ version }).where(eq(schema.billOfQuantities.id, boqId));
  return version;
}

/** Übernimmt importierte Zeilen (Excel/CSV-Einfügen) an das Ende des LV. Titelzeilen werden zu Titeln. */
export async function importRows(boqId: string, rows: import("./importer").ImportedRow[]) {
  if (!rows.length) throw invalid("Keine Zeilen zum Importieren.");
  if (rows.length > 5000) throw invalid("Maximal 5.000 Zeilen pro Import.");
  return db.transaction(async (tx) => {
    const secs = await tx.select().from(schema.billOfQuantitiesSections).where(eq(schema.billOfQuantitiesSections.boqId, boqId));
    const [{ m }] = await tx.select({ m: max(schema.billOfQuantitiesItems.sortOrder) }).from(schema.billOfQuantitiesItems).where(eq(schema.billOfQuantitiesItems.boqId, boqId));
    let sort = (m ?? -1) + 1, sSort = secs.length, sectionId: string | null = null, count = 0;
    const batch: (typeof schema.billOfQuantitiesItems.$inferInsert)[] = [];
    for (const r of rows) {
      if (r.kind === "section") {
        const [s] = await tx.insert(schema.billOfQuantitiesSections).values({ boqId, ordinal: "00", title: r.title.slice(0, 300), sortOrder: sSort++ }).returning();
        sectionId = s.id;
      } else {
        if (!sectionId) {
          const [s] = await tx.insert(schema.billOfQuantitiesSections).values({ boqId, ordinal: "00", title: "Importierte Positionen", sortOrder: sSort++ }).returning();
          sectionId = s.id;
        }
        batch.push({ boqId, sectionId, ordinal: "00.000", shortText: r.shortText.slice(0, 500), longText: r.longText?.slice(0, 10000) || null, quantity: normalizeQty(r.quantity), unit: r.unit.slice(0, 20) || "psch", estUnitPriceCents: r.estUnitPriceCents, sortOrder: sort++, quantitySource: "extracted" });
        count++;
      }
    }
    for (let i = 0; i < batch.length; i += 500) await tx.insert(schema.billOfQuantitiesItems).values(batch.slice(i, i + 500));
    await renumber(tx, boqId);
    await touchBoq(tx, boqId);
    return count;
  });
}
