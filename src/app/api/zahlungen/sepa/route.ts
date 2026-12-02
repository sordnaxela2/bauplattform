import { sepaExport } from "@/modules/accounting/service";
import { exportRoute, download } from "../../buchhaltung/_util";

/** SEPA-Überweisungsdatei (pain.001.001.09) für ausgewählte freigegebene Rechnungen. Nur POST aus der eigenen Seite. */
export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== new URL(req.url).host) return new Response("Ungültige Herkunft", { status: 403 });
  const fd = await req.formData();
  return exportRoute(req, "/app/zahlungen", async (actor) => {
    const r = await sepaExport(actor, fd.getAll("invoice").map(String), String(fd.get("executionDate") ?? ""));
    return download(r.xml, r.fileName, "application/xml; charset=utf-8");
  });
}
