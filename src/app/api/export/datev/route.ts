import { exportDatev } from "@/modules/exports/service";
import { fileHeaders, withDownloadActor } from "../_util";

/** DATEV-Buchungsstapel (EXTF) als Download. POST aus dem Formular unter /app/buchhaltung. */
export async function POST(req: Request) {
  const fd = await req.formData();
  const s = (k: string) => String(fd.get(k) ?? "").trim();
  return withDownloadActor(req, "/app/buchhaltung", async (actor) => {
    const direction = s("direction") === "ausgang" ? "ausgang" : "eingang";
    const { fileName, bytes } = await exportDatev(actor, { from: s("from"), to: s("to"), direction });
    return new Response(new Uint8Array(bytes), { headers: fileHeaders(fileName, "text/csv; charset=windows-1252") });
  });
}
