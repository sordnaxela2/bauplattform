import { listTenders } from "@/modules/api/service";
import { withApi } from "../_lib";
import { instant, pageParams } from "../_params";

export async function GET(req: Request) {
  return withApi(req, "read:tenders", (p, url) => listTenders(p.orgId, {
    ...pageParams(url), status: url.searchParams.get("status"), projectId: url.searchParams.get("project_id"), updatedSince: instant(url, "updated_since"),
  }));
}
