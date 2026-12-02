import ExcelJS from "exceljs";
import { getSession } from "@/lib/session";
import { db } from "@/db";
import { audit } from "@/lib/audit";
import { AppError } from "@/lib/errors";
import { salesOverview } from "@/modules/sales/service";

/** Käuferliste mit MaBV-Raten und Zahlungseingängen (Excel). Nur eigene Projekte. */
export async function GET(_req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const s = await getSession();
  if (!s) return new Response("Anmeldung erforderlich", { status: 401 });
  const { projectId } = await params;
  let ov;
  try { ov = await salesOverview({ userId: s.id, orgId: s.org.id, role: s.role }, projectId); } catch (e) { if (e instanceof AppError) return new Response("Nicht gefunden", { status: 404 }); throw e; }
  const money = '#,##0.00 "€"';
  const wb = new ExcelJS.Workbook(); wb.creator = "Bauplattform"; wb.created = new Date();
  const e = (c: number | null | undefined) => (c == null ? null : c / 100);
  const s1 = wb.addWorksheet("Einheiten");
  s1.columns = [
    { header: "Einheit", width: 10 }, { header: "Art", width: 11 }, { header: "Geschoss", width: 9 }, { header: "m²", width: 8 }, { header: "Status", width: 11 },
    { header: "Käufer", width: 30 }, { header: "Verbraucher", width: 11 }, { header: "Kaufpreis", width: 15 }, { header: "KV am", width: 11 }, { header: "UR-Nr.", width: 12 },
    { header: "AV eingetragen", width: 13 }, { header: "angefordert", width: 15 }, { header: "bezahlt", width: 15 }, { header: "offen", width: 15 },
  ];
  for (const u of ov.units) {
    const rs = ov.requests.filter((r) => r.unitId === u.id && r.status !== "cancelled");
    const req = rs.reduce((a, r) => a + r.amountCents, 0), paid = rs.reduce((a, r) => a + r.paidCents, 0);
    s1.addRow([u.label, u.unitType, u.floor, u.areaM2 ? Number(u.areaM2) : null, { available: "frei", reserved: "reserviert", sold: "verkauft" }[u.status], u.buyerName, u.buyerIsConsumer ? "ja" : "nein",
      e(u.purchasePriceCents), u.contractSignedOn, u.deedNo, u.priorityNoticeOn, e(req), e(paid), e(req - paid)]);
  }
  for (const c of [8, 12, 13, 14]) s1.getColumn(c).numFmt = money;
  s1.getRow(1).font = { bold: true };
  const s2 = wb.addWorksheet("Zahlungsaufforderungen");
  s2.columns = [{ header: "Nr.", width: 14 }, { header: "Einheit", width: 10 }, { header: "Käufer", width: 28 }, { header: "Rate", width: 6 }, { header: "Anteil %", width: 9 }, { header: "Rate lt. Plan", width: 15 }, { header: "Sicherheit § 650m", width: 16 }, { header: "angefordert", width: 15 }, { header: "erstellt", width: 11 }, { header: "fällig", width: 11 }, { header: "bezahlt", width: 15 }, { header: "zuletzt bezahlt", width: 13 }, { header: "Status", width: 12 }];
  for (const r of ov.requests) {
    const u = ov.units.find((x) => x.id === r.unitId)!;
    s2.addRow([r.number, u.label, u.buyerName, r.installmentNo, r.shareBp / 100, e(r.grossCents), e(r.securityWithheldCents), e(r.amountCents), r.issuedOn, r.dueOn, e(r.paidCents), r.lastPaidOn, { issued: "offen", partially_paid: "teilbezahlt", paid: "bezahlt", cancelled: "storniert" }[r.status]]);
  }
  for (const c of [6, 7, 8, 11]) s2.getColumn(c).numFmt = money;
  s2.getRow(1).font = { bold: true };
  const s3 = wb.addWorksheet("Bautenstand");
  s3.columns = [{ header: "Rate", width: 6 }, { header: "Bauabschnitt", width: 55 }, { header: "Anteil %", width: 9 }, { header: "erreicht am", width: 12 }, { header: "bestätigt von", width: 25 }];
  for (const m of ov.milestones) s3.addRow([m.installmentNo, m.label, m.shareBp / 100, m.reachedOn, m.confirmedBy]);
  s3.getRow(1).font = { bold: true };
  const buf = await wb.xlsx.writeBuffer();
  await audit(db, { orgId: s.org.id, userId: s.id, action: "sales.exported", entity: "project", entityId: projectId });
  const name = `Vertrieb_${ov.project.name.replace(/[^\p{L}\p{N}]+/gu, "_").slice(0, 50)}_${new Date().toISOString().slice(0, 10)}.xlsx`;
  return new Response(new Uint8Array(buf as ArrayBuffer), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`, "cache-control": "private, no-store" } });
}
