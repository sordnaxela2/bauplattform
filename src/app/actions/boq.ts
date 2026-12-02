"use server";
import { withActor } from "./_util";
import { assertCan, type Actor } from "@/lib/actor";
import { invalid } from "@/lib/errors";
import { parseEuroToCents, parseQuantity } from "@/lib/money";
import * as boq from "@/modules/boq/service";
import { splitTable, parseRows } from "@/modules/boq/importer";

async function guard(a: Actor, boqId: string) {
  assertCan(a, "tender.manage");
  return boq.assertBoqEditable(boqId, a.orgId);
}
const ITEM_TYPES = ["normal", "alternative", "contingency"];
const SOURCES = ["confirmed", "estimated", "extracted", "ai_suggested", "unknown"] as const;

/** Ein Feld einer Position ändern. Eingaben kommen als Text (deutsches Zahlformat erlaubt). */
export async function updateBoqItemAction(boqId: string, itemId: string, field: string, value: string) {
  return withActor(async (a) => {
    await guard(a, boqId);
    const patch: boq.ItemPatch = {};
    switch (field) {
      case "shortText": patch.shortText = value.slice(0, 500); break;
      case "longText": patch.longText = value.slice(0, 10000) || null; break;
      case "unit": if (!value.trim()) throw invalid("Einheit fehlt."); patch.unit = value.trim().slice(0, 20); break;
      case "quantity": { const q = parseQuantity(value); if (q == null) throw invalid("Ungültige Menge."); patch.quantity = q; patch.quantitySource = "confirmed"; break; }
      case "estUnitPriceCents": { if (!value.trim()) { patch.estUnitPriceCents = null; break; } const c = parseEuroToCents(value); if (c == null) throw invalid("Ungültiger Preis."); patch.estUnitPriceCents = c; break; }
      case "itemType": if (!ITEM_TYPES.includes(value)) throw invalid("Ungültiger Positionstyp."); patch.itemType = value; break;
      case "quantitySource": if (!(SOURCES as readonly string[]).includes(value)) throw invalid("Ungültige Herkunft."); patch.quantitySource = value as (typeof SOURCES)[number]; break;
      case "materialRequirements": patch.materialRequirements = value.slice(0, 2000) || null; break;
      case "comment": patch.comment = value.slice(0, 2000) || null; break;
      case "costGroupCode": patch.costGroupCode = value.slice(0, 10) || null; break;
      default: throw invalid("Unbekanntes Feld.");
    }
    await boq.updateItem(boqId, itemId, patch);
  });
}
export async function addBoqItemAction(boqId: string, afterItemId: string | null, sectionId: string | null) {
  return withActor(async (a) => { await guard(a, boqId); return boq.addItem(boqId, afterItemId, sectionId); });
}
export async function duplicateBoqItemsAction(boqId: string, ids: string[]) {
  return withActor(async (a) => { await guard(a, boqId); await boq.duplicateItems(boqId, ids.slice(0, 1000)); });
}
export async function deleteBoqItemsAction(boqId: string, ids: string[]) {
  return withActor(async (a) => { await guard(a, boqId); await boq.deleteItems(boqId, ids.slice(0, 5000)); });
}
export async function moveBoqItemsAction(boqId: string, ids: string[], beforeItemId: string | null, sectionId: string | null) {
  return withActor(async (a) => { await guard(a, boqId); await boq.moveItems(boqId, ids.slice(0, 5000), beforeItemId, sectionId); });
}
export async function addBoqSectionAction(boqId: string, title: string) {
  return withActor(async (a) => { await guard(a, boqId); return boq.addSection(boqId, title); });
}
export async function renameBoqSectionAction(boqId: string, sectionId: string, title: string) {
  return withActor(async (a) => { await guard(a, boqId); await boq.renameSection(boqId, sectionId, title); });
}
export async function deleteBoqSectionAction(boqId: string, sectionId: string) {
  return withActor(async (a) => { await guard(a, boqId); await boq.deleteSection(boqId, sectionId); });
}
export async function previewImportAction(text: string) {
  return withActor(async () => {
    if (text.length > 2_000_000) throw invalid("Eingabe zu groß.");
    const r = parseRows(splitTable(text));
    return { items: r.rows.filter((x) => x.kind === "item").length, sections: r.rows.filter((x) => x.kind === "section").length, errors: r.errors.slice(0, 50), sample: r.rows.slice(0, 15) };
  });
}
export async function importBoqAction(boqId: string, text: string) {
  return withActor(async (a) => {
    await guard(a, boqId);
    if (text.length > 2_000_000) throw invalid("Eingabe zu groß.");
    const r = parseRows(splitTable(text));
    const n = await boq.importRows(boqId, r.rows);
    return n;
  });
}
