/**
 * API-Schlüssel je Organisation. Format "bpk_<32 Zeichen>", gespeichert wird nur der SHA-256-Hash.
 * Bewusst getrennt von persönlichen Zugriffstoken (Präfix "bp_"): ein API-Schlüssel gehört der Organisation,
 * hat nur Leserechte (Scopes) und überlebt den Austritt der Person, die ihn angelegt hat.
 */
import { and, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { assertCan, type Actor } from "@/lib/actor";
import { audit } from "@/lib/audit";
import { invalid, notFound } from "@/lib/errors";
import { randomToken } from "@/lib/hash";
import { API_KEY_PREFIX, hashApiKey, isApiScope, looksLikeApiKey, type ApiScope } from "./scopes";

export { API_SCOPES, API_KEY_PREFIX, hashApiKey, looksLikeApiKey, isApiScope, type ApiScope } from "./scopes";

export async function createApiKey(actor: Actor, input: { name: string; scopes: string[]; expiresAt: string | null }) {
  assertCan(actor, "api.manage");
  const name = input.name.trim().slice(0, 80);
  if (!name) throw invalid("Bitte einen Namen angeben, z. B. „ERP-Anbindung“.");
  const scopes = [...new Set(input.scopes)].filter(isApiScope);
  if (!scopes.length) throw invalid("Bitte mindestens eine Berechtigung auswählen.");
  let expiresAt: Date | null = null;
  if (input.expiresAt) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.expiresAt)) throw invalid("Ungültiges Ablaufdatum.");
    expiresAt = new Date(`${input.expiresAt}T23:59:59Z`);
    if (expiresAt < new Date()) throw invalid("Das Ablaufdatum muss in der Zukunft liegen.");
  }
  const key = `${API_KEY_PREFIX}${randomToken()}`;
  const [row] = await db.insert(schema.apiKeys).values({
    organizationId: actor.orgId, name, keyPrefix: key.slice(0, 10), keyHash: hashApiKey(key), scopes, createdById: actor.userId, expiresAt,
  }).returning();
  await audit(db, { orgId: actor.orgId, userId: actor.userId, action: "api_key.created", entity: "api_key", entityId: row.id, data: { name, scopes } });
  return { id: row.id, key };
}

export async function revokeApiKey(actor: Actor, keyId: string) {
  assertCan(actor, "api.manage");
  const row = await db.query.apiKeys.findFirst({ where: and(eq(schema.apiKeys.id, keyId), eq(schema.apiKeys.organizationId, actor.orgId)) });
  if (!row) throw notFound("Schlüssel nicht gefunden.");
  if (row.revokedAt) return;
  await db.update(schema.apiKeys).set({ revokedAt: new Date() }).where(eq(schema.apiKeys.id, keyId));
  await audit(db, { orgId: actor.orgId, userId: actor.userId, action: "api_key.revoked", entity: "api_key", entityId: keyId });
}

export async function listApiKeys(orgId: string) {
  return db.select().from(schema.apiKeys).where(eq(schema.apiKeys.organizationId, orgId)).orderBy(schema.apiKeys.createdAt);
}

export type ApiPrincipal = { keyId: string; orgId: string; orgKind: string; scopes: ApiScope[] };

/** Prüft einen Bearer-Schlüssel. Liefert null bei unbekanntem, widerrufenem oder abgelaufenem Schlüssel. */
export async function authenticateApiKey(key: string): Promise<ApiPrincipal | null> {
  if (!looksLikeApiKey(key)) return null;
  const [row] = await db.select({ k: schema.apiKeys, kind: schema.organizations.kind }).from(schema.apiKeys)
    .innerJoin(schema.organizations, eq(schema.organizations.id, schema.apiKeys.organizationId))
    .where(and(eq(schema.apiKeys.keyHash, hashApiKey(key)), isNull(schema.apiKeys.revokedAt))).limit(1);
  if (!row || (row.k.expiresAt && row.k.expiresAt < new Date())) return null;
  // Zuletzt genutzt höchstens minütlich schreiben
  if (!row.k.lastUsedAt || Date.now() - row.k.lastUsedAt.getTime() > 60_000) {
    await db.update(schema.apiKeys).set({ lastUsedAt: new Date() }).where(eq(schema.apiKeys.id, row.k.id));
  }
  return { keyId: row.k.id, orgId: row.k.organizationId, orgKind: row.kind, scopes: (row.k.scopes as string[]).filter(isApiScope) };
}
