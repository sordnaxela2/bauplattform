import { AppError } from "@/lib/errors";
import { rateLimit } from "@/lib/rateLimit";
import { authenticateApiKey, type ApiPrincipal, type ApiScope } from "@/modules/api/keys";

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra } });

export const apiError = (status: number, code: string, message: string, extra?: Record<string, string>) => json({ error: { code, message } }, status, extra);

/**
 * Gemeinsamer Rahmen für /api/v1: Bearer-Schlüssel prüfen, Scope prüfen, Rate-Limit (120/min je Schlüssel),
 * Fachfehler als JSON. Fremde Datensätze → 404.
 */
export async function withApi(req: Request, scope: ApiScope | null, fn: (p: ApiPrincipal, url: URL) => Promise<unknown | Response>): Promise<Response> {
  const auth = req.headers.get("authorization") ?? "";
  const key = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!key) return apiError(401, "unauthorized", "API-Schlüssel fehlt (Header Authorization: Bearer bpk_…).", { "www-authenticate": "Bearer" });
  const p = await authenticateApiKey(key);
  if (!p) return apiError(401, "unauthorized", "API-Schlüssel ungültig, abgelaufen oder widerrufen.", { "www-authenticate": "Bearer" });
  if (!rateLimit(`api:${p.keyId}`, 120, 60_000)) return apiError(429, "rate_limited", "Zu viele Anfragen. Höchstens 120 pro Minute je Schlüssel.", { "retry-after": "60" });
  if (scope && !p.scopes.includes(scope)) return apiError(403, "insufficient_scope", `Dem Schlüssel fehlt die Berechtigung ${scope}.`);
  try {
    const out = await fn(p, new URL(req.url));
    return out instanceof Response ? out : json(out);
  } catch (e) {
    if (e instanceof AppError) {
      if (e.code === "not_found") return apiError(404, "not_found", "Nicht gefunden.");
      if (e.code === "forbidden") return apiError(403, "forbidden", e.message);
      return apiError(400, "invalid_request", e.message);
    }
    console.error(e);
    return apiError(500, "internal_error", "Interner Fehler.");
  }
}

