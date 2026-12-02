import { getSession } from "@/lib/session";
import { AppError } from "@/lib/errors";
import type { Actor } from "@/lib/actor";

/** Gemeinsamer Rahmen der Export-Routen: Anmeldung, Fehler als Hinweis auf der Ausgangsseite. */
export async function exportRoute(req: Request, back: string, fn: (actor: Actor, url: URL) => Promise<Response>) {
  const s = await getSession();
  if (!s) return new Response("Anmeldung erforderlich", { status: 401 });
  const url = new URL(req.url);
  try {
    return await fn({ userId: s.id, orgId: s.org.id, role: s.role }, url);
  } catch (e) {
    if (e instanceof AppError) return Response.redirect(new URL(`${back}${back.includes("?") ? "&" : "?"}fehler=${encodeURIComponent(e.message)}`, url), 303);
    throw e;
  }
}

export const download = (body: BodyInit, fileName: string, type: string) =>
  new Response(body, { headers: { "content-type": type, "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`, "cache-control": "private, no-store" } });
