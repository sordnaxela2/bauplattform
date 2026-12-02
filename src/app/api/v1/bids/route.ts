import { listBids } from "@/modules/api/service";
import { withApi } from "../_lib";
import { instant, pageParams } from "../_params";

/** Angebote, z. B. alle in einer Woche eingegangenen: ?submitted_from=2026-11-23&submitted_to=2026-11-29 */
export async function GET(req: Request) {
  return withApi(req, "read:bids", (p, url) => listBids(p.orgId, {
    ...pageParams(url), tenderId: url.searchParams.get("tender_id"), projectId: url.searchParams.get("project_id"), status: url.searchParams.get("status"),
    from: instant(url, "submitted_from"), to: instant(url, "submitted_to", true),
  }));
}
