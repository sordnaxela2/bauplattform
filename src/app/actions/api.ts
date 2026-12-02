"use server";
import { withActor, str } from "./_util";
import { createApiKey, revokeApiKey } from "@/modules/api/keys";

/** Der Klartext-Schlüssel wird genau einmal in der Erfolgsmeldung gezeigt und nicht gespeichert. */
export async function createApiKeyAction(fd: FormData) {
  const r = await withActor(async (a) => (await createApiKey(a, { name: str(fd, "name"), scopes: fd.getAll("scopes").map(String), expiresAt: str(fd, "expiresAt") || null })).key);
  if (r.ok) r.message = `Schlüssel erstellt. Jetzt kopieren, er wird nur einmal angezeigt: ${r.data}`;
  return r;
}
export async function revokeApiKeyAction(keyId: string) {
  return withActor((a) => revokeApiKey(a, keyId), "Schlüssel widerrufen.");
}
