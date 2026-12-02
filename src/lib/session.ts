import "server-only";
import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { cache } from "react";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";

const COOKIE = "bp_session";
const MAX_AGE = 60 * 60 * 24 * 14;

function key() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET fehlt oder ist kürzer als 32 Zeichen.");
  return new TextEncoder().encode(s);
}

export async function createSession(userId: string, orgId: string) {
  const token = await new SignJWT({ uid: userId, oid: orgId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(key());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: MAX_AGE,
  });
}

export async function destroySession() {
  (await cookies()).delete(COOKIE);
}

export type SessionUser = {
  id: string; email: string; name: string; isPlatformAdmin: boolean;
  org: { id: string; name: string; kind: "client" | "contractor" | "both" | "bank" | "platform"; slug: string };
  role: typeof schema.memberRole.enumValues[number];
  memberships: { id: string; name: string; kind: string }[];
};

/** Lädt die Sitzung inkl. aktiver Organisation. Prüft die Mitgliedschaft bei jedem Request erneut. */
export const getSession = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  let payload: { uid?: string; oid?: string };
  try {
    payload = (await jwtVerify(token, key())).payload as typeof payload;
  } catch {
    return null;
  }
  if (!payload.uid || !payload.oid) return null;
  const user = await db.query.users.findFirst({ where: eq(schema.users.id, payload.uid) });
  if (!user) return null;
  const rows = await db
    .select({ org: schema.organizations, role: schema.organizationMembers.role })
    .from(schema.organizationMembers)
    .innerJoin(schema.organizations, eq(schema.organizations.id, schema.organizationMembers.organizationId))
    .where(eq(schema.organizationMembers.userId, user.id));
  const active = rows.find((r) => r.org.id === payload.oid) ?? rows[0];
  if (!active) return null;
  return {
    id: user.id, email: user.email, name: user.name, isPlatformAdmin: user.isPlatformAdmin,
    org: { id: active.org.id, name: active.org.name, kind: active.org.kind, slug: active.org.slug },
    role: active.role,
    memberships: rows.map((r) => ({ id: r.org.id, name: r.org.name, kind: r.org.kind })),
  };
});

export async function isMember(userId: string, orgId: string) {
  const r = await db.query.organizationMembers.findFirst({
    where: and(eq(schema.organizationMembers.userId, userId), eq(schema.organizationMembers.organizationId, orgId)),
  });
  return !!r;
}
