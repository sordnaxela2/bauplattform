import type { MemberRole } from "./permissions";
import { can, type Permission } from "./permissions";
import { forbidden } from "./errors";

/** Minimaler Ausführungskontext für Domänen-Services (unabhängig von Next.js, nutzbar in Seeds/Tests). */
export type Actor = { userId: string; orgId: string; role: MemberRole };

export function assertCan(actor: Actor, perm: Permission) {
  if (!can(actor.role, perm)) throw forbidden();
}
