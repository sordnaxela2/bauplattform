import "server-only";
import { randomBytes } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Actor } from "@/lib/actor";
import { audit } from "@/lib/audit";
import { invalid, notFound } from "@/lib/errors";
import { sha256 } from "@/lib/hash";

/** Persönliche Zugangsschlüssel für externe KI-Assistenten. Format: bp_<40 Zeichen>. Nur Hash gespeichert. */
export const MAX_TOKENS_PER_USER = 10;

export async function createApiToken(actor: Actor, name: string) {
  const n = name.trim().slice(0, 60);
  if (n.length < 2) throw invalid("Bitte einen Namen angeben, z. B. „Claude Desktop“.");
  const active = await db.select({ id: schema.apiTokens.id }).from(schema.apiTokens).where(and(eq(schema.apiTokens.userId, actor.userId), isNull(schema.apiTokens.revokedAt)));
  if (active.length >= MAX_TOKENS_PER_USER) throw invalid(`Höchstens ${MAX_TOKENS_PER_USER} aktive Schlüssel. Bitte einen alten widerrufen.`);
  const token = `bp_${randomBytes(30).toString("base64url")}`;
  const [row] = await db.insert(schema.apiTokens).values({ organizationId: actor.orgId, userId: actor.userId, name: n, prefix: token.slice(0, 10), tokenHash: sha256(token) }).returning();
  await audit(db, { orgId: actor.orgId, userId: actor.userId, action: "api_token.created", entity: "api_token", entityId: row.id, data: { name: n } });
  return { token, id: row.id };
}

export async function listApiTokens(actor: Actor) {
  return db.select({ id: schema.apiTokens.id, name: schema.apiTokens.name, prefix: schema.apiTokens.prefix, createdAt: schema.apiTokens.createdAt, lastUsedAt: schema.apiTokens.lastUsedAt, revokedAt: schema.apiTokens.revokedAt })
    .from(schema.apiTokens).where(and(eq(schema.apiTokens.userId, actor.userId), eq(schema.apiTokens.organizationId, actor.orgId))).orderBy(desc(schema.apiTokens.createdAt));
}

export async function revokeApiToken(actor: Actor, id: string) {
  const r = await db.update(schema.apiTokens).set({ revokedAt: new Date() }).where(and(eq(schema.apiTokens.id, id), eq(schema.apiTokens.userId, actor.userId), isNull(schema.apiTokens.revokedAt))).returning();
  if (!r.length) throw notFound("Schlüssel nicht gefunden.");
  await audit(db, { orgId: actor.orgId, userId: actor.userId, action: "api_token.revoked", entity: "api_token", entityId: id });
}

/** Prüft einen Bearer-Schlüssel; Mitgliedschaft und Rolle werden bei jedem Aufruf neu gelesen. */
export async function authenticateApiToken(token: string | null | undefined): Promise<(Actor & { tokenId: string; userName: string; orgName: string }) | null> {
  if (!token || !/^bp_[A-Za-z0-9_-]{30,60}$/.test(token)) return null;
  const t = await db.query.apiTokens.findFirst({ where: and(eq(schema.apiTokens.tokenHash, sha256(token)), isNull(schema.apiTokens.revokedAt)) });
  if (!t) return null;
  const m = await db.query.organizationMembers.findFirst({ where: and(eq(schema.organizationMembers.userId, t.userId), eq(schema.organizationMembers.organizationId, t.organizationId)) });
  if (!m) return null;
  const [u, o] = await Promise.all([db.query.users.findFirst({ where: eq(schema.users.id, t.userId) }), db.query.organizations.findFirst({ where: eq(schema.organizations.id, t.organizationId) })]);
  if (!t.lastUsedAt || Date.now() - t.lastUsedAt.getTime() > 60_000) await db.update(schema.apiTokens).set({ lastUsedAt: new Date() }).where(eq(schema.apiTokens.id, t.id));
  return { userId: t.userId, orgId: t.organizationId, role: m.role, tokenId: t.id, userName: u?.name ?? "", orgName: o?.name ?? "" };
}
