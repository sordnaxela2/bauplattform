import { getTender } from "@/modules/api/service";
import { withApi } from "../../_lib";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withApi(req, "read:tenders", (p) => getTender(p.orgId, id));
}
