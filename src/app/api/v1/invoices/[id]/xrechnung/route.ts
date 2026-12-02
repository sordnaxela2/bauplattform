import { exportXRechnung } from "@/modules/exports/service";
import { notFound } from "@/lib/errors";
import { withApi } from "../../../_lib";

/** XRechnung (UBL) einer eingereichten Rechnung als XML. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withApi(req, "read:invoices", async (p) => {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound();
    // API-Schlüssel handeln ohne Person: Audit-Eintrag ohne Benutzer
    const { fileName, xml } = await exportXRechnung({ userId: null as unknown as string, orgId: p.orgId, role: "viewer" }, id);
    return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8", "content-disposition": `attachment; filename="${fileName}"`, "cache-control": "no-store" } });
  });
}
