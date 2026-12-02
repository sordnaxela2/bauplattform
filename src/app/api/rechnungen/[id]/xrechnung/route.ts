import { createHash } from "node:crypto";
import { getSession } from "@/lib/session";
import { loadInvoiceForUser } from "@/lib/authz";
import { AppError } from "@/lib/errors";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { xrechnungForInvoice } from "@/modules/einvoice/service";

/** XRechnung (CII) einer eingereichten Rechnung – für Aussteller und Empfänger. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return new Response("Anmeldung erforderlich", { status: 401 });
  const { id } = await params;
  try { await loadInvoiceForUser(s, id); } catch (e) { if (e instanceof AppError) return new Response("Nicht gefunden", { status: 404 }); throw e; }
  const r = await xrechnungForInvoice(id);
  if (!r.ok) return new Response(`E-Rechnung kann nicht erzeugt werden. Es fehlen:\n- ${r.missing.join("\n- ")}`, { status: 422, headers: { "content-type": "text/plain; charset=utf-8" } });
  const sha = createHash("sha256").update(r.xml).digest("hex");
  await db.insert(schema.exportBatches).values({ organizationId: s.org.id, kind: "xrechnung", itemCount: 1, totalCents: r.invoice.grossCents, fileName: r.fileName, sha256: sha, createdById: s.id });
  await audit(db, { orgId: s.org.id, userId: s.id, action: "invoice.xrechnung_exported", entity: "invoice", entityId: id, data: { sha256: sha } });
  return new Response(r.xml, { headers: { "content-type": "application/xml; charset=utf-8", "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(r.fileName)}`, "cache-control": "private, no-store" } });
}
