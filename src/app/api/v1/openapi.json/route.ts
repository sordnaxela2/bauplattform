import { openApiSpec } from "@/modules/api/openapi";

/** Öffentliche, maschinenlesbare API-Beschreibung (ohne Anmeldung). */
export function GET() {
  return Response.json(openApiSpec, { headers: { "cache-control": "public, max-age=300" } });
}
