import { getSession } from "@/lib/session";
import { AppError } from "@/lib/errors";
import type { Actor } from "@/lib/actor";

export const fileHeaders = (fileName: string, type: string) => ({
  "content-type": type,
  "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
  "cache-control": "private, no-store",
});

/**
 * Download-Routen: Sitzung prüfen. Fachfehler führen zurück auf die Ausgangsseite (?fehler=…),
 * fremde Daten antworten mit 404.
 */
export async function withDownloadActor(req: Request, backPath: string, fn: (actor: Actor) => Promise<Response>): Promise<Response> {
  const s = await getSession();
  if (!s) return new Response("Anmeldung erforderlich", { status: 401 });
  try {
    return await fn({ userId: s.id, orgId: s.org.id, role: s.role });
  } catch (e) {
    if (e instanceof AppError) {
      if (e.code === "not_found") return new Response("Nicht gefunden", { status: 404 });
      const url = new URL(backPath, req.url);
      url.searchParams.set("fehler", e.message);
      return Response.redirect(url, 303);
    }
    throw e;
  }
}
