import { exportSepa } from "@/modules/exports/service";
import { fileHeaders, withDownloadActor } from "../_util";

/** SEPA-Überweisungsdatei (pain.001.001.09) zum Import ins Online-Banking. Löst keine Zahlung aus. */
export async function POST(req: Request) {
  const fd = await req.formData();
  return withDownloadActor(req, "/app/zahlungen", async (actor) => {
    const requestIds = fd.getAll("request").map(String);
    const { fileName, xml } = await exportSepa(actor, { executionDate: String(fd.get("executionDate") ?? ""), requestIds });
    return new Response(xml, { headers: fileHeaders(fileName, "application/xml; charset=utf-8") });
  });
}
