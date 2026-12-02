import { BRAND } from "@/lib/brand";
import ExcelJS from "exceljs";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSession } from "@/lib/session";
import { loadBoq } from "@/modules/boq/service";
import { canViewTenderDetails } from "@/modules/tenders/access";
import { AppError } from "@/lib/errors";
import { lineTotal } from "@/lib/money";

export async function GET(_req: Request, { params }: { params: Promise<{ boqId: string }> }) {
  const s = await getSession();
  if (!s) return new Response("Anmeldung erforderlich", { status: 401 });
  const { boqId } = await params;
  let data;
  try { data = await loadBoq(boqId); } catch (e) { if (e instanceof AppError) return new Response("Nicht gefunden", { status: 404 }); throw e; }
  let allowed = data.boq.organizationId === s.org.id;
  if (!allowed && data.boq.tenderId) {
    const t = await db.query.tenders.findFirst({ where: eq(schema.tenders.id, data.boq.tenderId) });
    allowed = !!t && (await canViewTenderDetails(s.org.id, t));
  }
  if (!allowed) return new Response("Nicht gefunden", { status: 404 });
  const owner = data.boq.organizationId === s.org.id;
  const wb = new ExcelJS.Workbook();
  wb.creator = BRAND.name;
  const ws = wb.addWorksheet("LV");
  const cols = [{ header: "OZ", key: "oz", width: 10 }, { header: "Kurztext", key: "kt", width: 60 }, { header: "Langtext", key: "lt", width: 60 }, { header: "Menge", key: "qty", width: 12 }, { header: "Einheit", key: "unit", width: 10 }, { header: "Typ", key: "type", width: 12 }];
  // Bieter erhalten leere Preisspalten zum Ausfüllen; Kostenschätzung nur für den Eigentümer
  ws.columns = [...cols, { header: owner ? "EP Schätzung (€)" : "EP (€)", key: "ep", width: 14 }, { header: owner ? "GP Schätzung (€)" : "GP (€)", key: "gp", width: 14 }];
  ws.getRow(1).font = { bold: true };
  const TYPES: Record<string, string> = { normal: "Normal", alternative: "Alternativ", contingency: "Bedarfsposition" };
  for (const sec of data.sections) {
    const r = ws.addRow({ oz: sec.ordinal, kt: sec.title });
    r.font = { bold: true };
    for (const it of data.items.filter((i) => i.sectionId === sec.id)) {
      const row = ws.addRow({ oz: it.ordinal, kt: it.shortText, lt: it.longText ?? "", qty: Number(it.quantity), unit: it.unit, type: TYPES[it.itemType] ?? it.itemType,
        ep: owner && it.estUnitPriceCents != null ? it.estUnitPriceCents / 100 : null, gp: owner && it.estUnitPriceCents != null ? lineTotal(it.quantity, it.estUnitPriceCents) / 100 : null });
      if (!owner) (row.getCell("gp") as ExcelJS.Cell).value = { formula: `D${row.number}*G${row.number}` };
    }
  }
  ws.getColumn("qty").numFmt = "#,##0.000";
  ws.getColumn("ep").numFmt = "#,##0.00";
  ws.getColumn("gp").numFmt = "#,##0.00";
  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  const name = `LV_${data.boq.title.replace(/[^\p{L}\p{N}]+/gu, "_").slice(0, 60)}.xlsx`;
  return new Response(new Uint8Array(buf), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`, "cache-control": "private, no-store" } });
}
