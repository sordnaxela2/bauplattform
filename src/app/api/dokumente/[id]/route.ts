import { getSession } from "@/lib/session";
import { readDocumentForOrg } from "@/modules/documents/service";
import { AppError } from "@/lib/errors";

/** Authentifizierter Download. Dateien werden immer als Anhang mit nosniff ausgeliefert (kein Inline-Rendering). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return new Response("Anmeldung erforderlich", { status: 401 });
  const { id } = await params;
  try {
    const { doc, ver, buf } = await readDocumentForOrg(s.org.id, id);
    return new Response(new Uint8Array(buf), { headers: {
      "content-type": ver.mimeType, "content-length": String(buf.length), "x-content-type-options": "nosniff",
      "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(doc.name)}`, "cache-control": "private, no-store",
      "content-security-policy": "default-src 'none'; sandbox",
    } });
  } catch (e) {
    if (e instanceof AppError) return new Response("Nicht gefunden", { status: 404 });
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return new Response("Datei nicht mehr vorhanden", { status: 410 });
    throw e;
  }
}
