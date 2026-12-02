import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { withApi } from "../_lib";

/** Prüft den Schlüssel und zeigt Organisation und Berechtigungen. */
export async function GET(req: Request) {
  return withApi(req, null, async (p) => {
    const org = await db.query.organizations.findFirst({ where: eq(schema.organizations.id, p.orgId) });
    return { organization: { id: p.orgId, name: org?.name, kind: p.orgKind }, scopes: p.scopes, api_version: "v1" };
  });
}
