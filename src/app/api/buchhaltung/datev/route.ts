import { datevExport } from "@/modules/accounting/service";
import { exportRoute, download } from "../_util";

/** DATEV-Buchungsstapel (EXTF) als CSV in Windows-1252. */
export async function GET(req: Request) {
  return exportRoute(req, "/app/buchhaltung", async (actor, url) => {
    const dir = url.searchParams.get("richtung") === "ausgang" ? "ausgang" : "eingang";
    const r = await datevExport(actor, dir, url.searchParams.get("von") ?? "", url.searchParams.get("bis") ?? "");
    return download(r.bytes as unknown as BodyInit, r.fileName, "text/csv; charset=windows-1252");
  });
}
