import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";

/**
 * Darf die Organisation eine Ausschreibung im Detail (inkl. LV und freigegebener Dokumente) sehen?
 * - Eigentümer: ja
 * - Öffentlich/gemischt veröffentlicht: ja (eingeloggt)
 * - Sonst nur mit Einladung
 */
export async function canViewTenderDetails(orgId: string, tender: typeof schema.tenders.$inferSelect) {
  if (tender.organizationId === orgId) return true;
  if (tender.status === "draft") return false;
  if (tender.visibility === "public" || tender.visibility === "mixed") return true;
  const inv = await db.query.tenderInvitations.findFirst({
    where: and(eq(schema.tenderInvitations.tenderId, tender.id), eq(schema.tenderInvitations.contractorOrgId, orgId)),
  });
  return !!inv;
}
