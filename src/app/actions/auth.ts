"use server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { createSession, destroySession, getSession, isMember } from "@/lib/session";
import { slugify } from "@/lib/utils";
import { centroidForPostalCode } from "@/db/catalog";
import { audit } from "@/lib/audit";
import { rateLimit, isLimited, clearLimit } from "@/lib/rateLimit";

export type FormState = { error?: string; fieldErrors?: Record<string, string> } | undefined;

export async function loginAction(_: FormState, fd: FormData): Promise<FormState> {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  const next = String(fd.get("next") ?? "");
  // Gezählt werden nur Fehlversuche (10 je 10 Minuten und E-Mail-Adresse)
  if (isLimited(`login:${email}`, 10)) return { error: "Zu viele Anmeldeversuche. Bitte in 10 Minuten erneut versuchen." };
  const user = await db.query.users.findFirst({ where: eq(schema.users.email, email) });
  if (!user?.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
    rateLimit(`login:${email}`, 10, 10 * 60_000);
    return { error: "E-Mail oder Passwort ist falsch." };
  }
  clearLimit(`login:${email}`);
  const m = await db.query.organizationMembers.findFirst({ where: eq(schema.organizationMembers.userId, user.id) });
  if (!m) return { error: "Ihr Zugang ist keinem Unternehmen zugeordnet." };
  await createSession(user.id, m.organizationId);
  await audit(db, { orgId: m.organizationId, userId: user.id, action: "auth.login", entity: "user", entityId: user.id });
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/app");
}

const RegisterSchema = z.object({
  name: z.string().min(2, "Bitte Ihren Namen angeben."),
  email: z.string().email("Bitte eine gültige E-Mail-Adresse angeben."),
  password: z.string().min(10, "Mindestens 10 Zeichen."),
  company: z.string().min(2, "Bitte den Firmennamen angeben."),
  kind: z.enum(["client", "contractor", "both"]),
  postalCode: z.string().regex(/^\d{5}$/, "Fünfstellige PLZ."),
  city: z.string().min(2, "Bitte den Ort angeben."),
  privacy: z.literal("on", { message: "Bitte der Datenschutzerklärung zustimmen." }),
});

export async function registerAction(_: FormState, fd: FormData): Promise<FormState> {
  const parsed = RegisterSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { fieldErrors: Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])) };
  const d = parsed.data;
  const email = d.email.toLowerCase();
  if (!rateLimit(`register:${email}`, 5, 60 * 60_000)) return { error: "Zu viele Versuche." };
  if (await db.query.users.findFirst({ where: eq(schema.users.email, email) })) return { fieldErrors: { email: "Für diese E-Mail besteht bereits ein Zugang." } };
  const c = centroidForPostalCode(d.postalCode);
  const { userId, orgId } = await db.transaction(async (tx) => {
    const [u] = await tx.insert(schema.users).values({ email, name: d.name, passwordHash: await bcrypt.hash(d.password, 12) }).returning();
    let slug = slugify(d.company) || "firma";
    if (await tx.query.organizations.findFirst({ where: eq(schema.organizations.slug, slug) })) slug = `${slug}-${u.id.slice(0, 6)}`;
    const [o] = await tx.insert(schema.organizations).values({ name: d.company, slug, kind: d.kind, postalCode: d.postalCode, city: d.city, lat: c ? String(c[0]) : null, lng: c ? String(c[1]) : null }).returning();
    await tx.insert(schema.organizationMembers).values({ organizationId: o.id, userId: u.id, role: "owner" });
    await tx.insert(schema.subscriptions).values({ organizationId: o.id, plan: "free" });
    await audit(tx, { orgId: o.id, userId: u.id, action: "auth.registered", entity: "organization", entityId: o.id });
    return { userId: u.id, orgId: o.id };
  });
  await createSession(userId, orgId);
  const next = String(fd.get("next") ?? "");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : d.kind === "contractor" ? "/app/profil?willkommen=1" : "/app");
}

export async function logoutAction() {
  await destroySession();
  redirect("/");
}

export async function switchOrgAction(fd: FormData) {
  const s = await getSession();
  const orgId = String(fd.get("orgId"));
  if (s && (await isMember(s.id, orgId))) await createSession(s.id, orgId);
  redirect("/app");
}
