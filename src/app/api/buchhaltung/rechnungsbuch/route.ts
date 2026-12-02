import { invoiceJournalXlsx } from "@/modules/accounting/service";
import { exportRoute, download } from "../_util";

export async function GET(req: Request) {
  return exportRoute(req, "/app/buchhaltung", async (actor, url) => {
    const dir = url.searchParams.get("richtung") === "ausgang" ? "ausgang" : "eingang";
    const r = await invoiceJournalXlsx(actor, dir, url.searchParams.get("von") ?? "1900-01-01", url.searchParams.get("bis") ?? "2999-12-31");
    return download(r.buf as unknown as BodyInit, r.fileName, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  });
}
