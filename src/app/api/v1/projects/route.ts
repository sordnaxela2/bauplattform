import { listProjects } from "@/modules/api/service";
import { withApi } from "../_lib";
import { pageParams } from "../_params";

export async function GET(req: Request) {
  return withApi(req, "read:projects", (p, url) => listProjects(p.orgId, pageParams(url)));
}
