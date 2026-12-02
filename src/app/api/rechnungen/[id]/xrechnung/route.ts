import { exportXRechnung } from "@/modules/exports/service";
import { fileHeaders, withDownloadActor } from "../../../export/_util";

/** XRechnung (UBL) einer eingereichten Rechnung. Aussteller und Empfänger, sonst 404. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withDownloadActor(req, `/app/rechnungen/${id}`, async (actor) => {
    const { fileName, xml } = await exportXRechnung(actor, id);
    return new Response(xml, { headers: fileHeaders(fileName, "application/xml; charset=utf-8") });
  });
}
