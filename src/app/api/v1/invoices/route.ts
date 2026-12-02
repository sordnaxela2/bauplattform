import { invalid } from "@/lib/errors";
import { listInvoices } from "@/modules/api/service";
import { withApi } from "../_lib";
import { day, pageParams } from "../_params";

export async function GET(req: Request) {
  return withApi(req, "read:invoices", (p, url) => {
    const d = url.searchParams.get("direction") ?? (p.orgKind === "contractor" ? "outgoing" : "incoming");
    if (d !== "incoming" && d !== "outgoing") throw invalid("direction muss incoming oder outgoing sein.");
    return listInvoices(p.orgId, { ...pageParams(url), direction: d, from: day(url, "issued_from"), to: day(url, "issued_to"), status: url.searchParams.get("status"), projectId: url.searchParams.get("project_id") });
  });
}
