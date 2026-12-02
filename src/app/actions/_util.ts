import "server-only";
import { AppError } from "@/lib/errors";
import { requireUserAction } from "@/lib/authz";
import type { Actor } from "@/lib/actor";
import type { SessionUser } from "@/lib/session";

export type ActionResult<T = unknown> = { ok: true; data?: T; message?: string } | { ok: false; error: string };

export async function withActor<T>(fn: (actor: Actor, user: SessionUser) => Promise<T>, message?: string): Promise<ActionResult<T>> {
  try {
    const user = await requireUserAction();
    const data = await fn({ userId: user.id, orgId: user.org.id, role: user.role }, user);
    return { ok: true, data, message };
  } catch (e) {
    if (e instanceof AppError) return { ok: false, error: e.message };
    // Redirects (NEXT_REDIRECT) durchreichen
    if (e && typeof e === "object" && "digest" in e && String((e as { digest: string }).digest).startsWith("NEXT_")) throw e;
    console.error(e);
    return { ok: false, error: "Ein unerwarteter Fehler ist aufgetreten. Bitte erneut versuchen." };
  }
}

export const str = (fd: FormData, k: string) => { const v = fd.get(k); return typeof v === "string" ? v.trim() : ""; };
