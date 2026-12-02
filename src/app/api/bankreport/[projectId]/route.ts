import { getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { bankReportXlsx, bankCanView } from "@/modules/reporting/bankReport";
import { audit } from "@/lib/audit";

/** Bankreport (Excel). Zugriff: Projekteigentümer mit Controlling-Recht oder Bank mit freigegebenem Zugriff. */
export async function GET(_req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const s = await getSession();
  if (!s) return new Response("Anmeldung erforderlich", { status: 401 });
  const { projectId } = await params;
  const p = await db.query.projects.findFirst({ where: eq(schema.projects.id, projectId) });
  if (!p) return new Response("Nicht gefunden", { status: 404 });
  const owner = p.organizationId === s.org.id && can(s.role, "controlling.view");
  const bank = s.org.kind === "bank" && (await bankCanView(s.org.id, projectId));
  if (!owner && !bank) return new Response("Nicht gefunden", { status: 404 });
  const buf = await bankReportXlsx(projectId);
  await audit(db, { orgId: s.org.id, userId: s.id, action: "bankreport.exported", entity: "project", entityId: projectId });
  const name = `Bankreport_${p.name.replace(/[^\p{L}\p{N}]+/gu, "_").slice(0, 50)}_${new Date().toISOString().slice(0, 10)}.xlsx`;
  return new Response(new Uint8Array(buf), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`, "cache-control": "private, no-store" } });
}
