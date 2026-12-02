import { db, schema, type Tx } from "@/db";

export async function audit(
  tx: Tx | typeof db,
  e: { orgId?: string | null; userId?: string | null; action: string; entity: string; entityId?: string | null; data?: unknown },
) {
  await tx.insert(schema.auditLogs).values({
    organizationId: e.orgId ?? null, userId: e.userId ?? null, action: e.action, entity: e.entity,
    entityId: e.entityId ?? null, data: (e.data ?? null) as never,
  });
}
