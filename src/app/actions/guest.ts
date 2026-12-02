"use server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { AppError, invalid } from "@/lib/errors";
import { createSession, getSession } from "@/lib/session";
import { can } from "@/lib/permissions";
import { audit } from "@/lib/audit";
import { slugify } from "@/lib/utils";
import { centroidForPostalCode } from "@/db/catalog";
import { rateLimit, isLimited, clearLimit } from "@/lib/rateLimit";
import { draftFromOwnAi, draftJobFromText } from "@/modules/ai/jobDraft";
import {
  applyAiDraft, claimGuestDraft, createGuestDraft, findGuestDraft, guestIssues, removeGuestFile, restartGuestDraft, saveGuestDraft, storeGuestFile,
  type GuestData,
} from "@/modules/guest/service";
import type { ActionResult } from "./_util";
import type { FormState } from "./auth";

const COOKIE = "bp_guest";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

async function setGuestCookie(token: string) {
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: COOKIE_MAX_AGE });
}
async function guestToken() { return (await cookies()).get(COOKIE)?.value ?? null; }
async function clientIp() { return (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "local"; }

async function guarded<T>(fn: () => Promise<T>, message?: string): Promise<ActionResult<T>> {
  try { return { ok: true, data: await fn(), message }; }
  catch (e) {
    if (e instanceof AppError) return { ok: false, error: e.message };
    if (e && typeof e === "object" && "digest" in e && String((e as { digest: string }).digest).startsWith("NEXT_")) throw e;
    console.error(e);
    return { ok: false, error: "Ein unerwarteter Fehler ist aufgetreten. Bitte erneut versuchen." };
  }
}

/** Liefert das Token eines offenen Gastentwurfs; legt bei Bedarf einen neuen an (erste Eingabe). */
async function ensureGuest(source = "direkt") {
  const t = await guestToken();
  const g = await findGuestDraft(t);
  if (t && g && g.status === "open") return t;
  if (!rateLimit(`guest:create:${await clientIp()}`, 30, 60 * 60_000)) throw invalid("Zu viele neue Entwürfe. Bitte später erneut versuchen.");
  const { token } = await createGuestDraft(source);
  await setGuestCookie(token);
  return token;
}

export async function guestSaveAction(patch: Partial<GuestData>, step?: string) {
  return guarded(async () => {
    const token = await ensureGuest();
    await saveGuestDraft(token, patch, step);
    return true;
  });
}

export async function guestUploadAction(fd: FormData) {
  return guarded(async () => {
    if (!rateLimit(`guest:upload:${await clientIp()}`, 40, 60 * 60_000)) throw invalid("Zu viele Uploads. Bitte später erneut versuchen.");
    const token = await ensureGuest();
    const files = fd.getAll("file").filter((f): f is File => f instanceof File && f.size > 0);
    if (!files.length) throw invalid("Bitte eine Datei auswählen.");
    const out = [];
    for (const f of files.slice(0, 6)) out.push(await storeGuestFile(token, f));
    return out.map((f) => ({ key: f.key, name: f.name, mime: f.mime, size: f.size }));
  }, "Hochgeladen.");
}

export async function guestRemoveFileAction(key: string) {
  return guarded(async () => { const t = await guestToken(); if (!t) throw invalid("Kein Entwurf vorhanden."); await removeGuestFile(t, key); return true; });
}

export async function guestRestartAction() {
  return guarded(async () => { const t = await guestToken(); if (t && (await findGuestDraft(t))?.status === "open") await restartGuestDraft(t); return true; });
}

/** „Mit KI beschreiben“: Freitext → strukturierter Entwurf. Alles wird als KI-Vorschlag markiert und muss bestätigt werden. */
export async function guestAiDraftAction(text: string) {
  return guarded(async () => {
    if (text.trim().length < 15) throw invalid("Bitte beschreiben Sie Ihr Vorhaben in ein, zwei Sätzen.");
    if (!rateLimit(`guest:ai:${await clientIp()}`, 10, 10 * 60_000)) throw invalid("Zu viele Anfragen. Bitte wählen Sie die Leistung direkt aus.");
    const token = await ensureGuest("ki");
    const g = (await findGuestDraft(token))!;
    const s = await draftJobFromText({ guestDraftId: g.id }, text);
    const r = await applyAiDraft(token, s, text);
    return { provider: s.provider, hints: s.hints, trades: r.tradeIds.length, filled: r.filled, pending: r.pending };
  });
}

/** Ergebnis aus dem eigenen ChatGPT/Claude übernehmen (eingefügter Text). Alles wird als KI-Vorschlag markiert. */
export async function guestOwnAiImportAction(raw: string) {
  return guarded(async () => {
    if (!rateLimit(`guest:ownai:${await clientIp()}`, 20, 10 * 60_000)) throw invalid("Zu viele Anfragen. Bitte kurz warten.");
    const s = await draftFromOwnAi(raw);
    if (!s) throw invalid("Das Ergebnis konnte nicht gelesen werden. Bitte den kompletten Block ab „BAUPLATTFORM-AUFTRAG“ einfügen.");
    const token = await ensureGuest("ki");
    const r = await applyAiDraft(token, s, s.description ?? "");
    return { trades: r.tradeIds.length, filled: r.filled };
  });
}

/** Prüft vor dem Kontoschritt, ob alles Nötige angegeben ist. */
export async function guestCheckAction() {
  return guarded(async () => {
    const g = await findGuestDraft(await guestToken());
    if (!g) return [{ step: "leistung", message: "Bitte wählen Sie zuerst eine Leistung." }];
    return guestIssues(g.data as GuestData);
  });
}

// ------------------------------------------------------------------ Abschluss: Konto anlegen oder anmelden
async function finish(userId: string, orgId: string, role: typeof schema.memberRole.enumValues[number], token: string, publish: boolean): Promise<never> {
  if (!can(role, "tender.manage")) redirect("/app?hinweis=keine-ausschreibungsrechte");
  const r = await claimGuestDraft({ userId, orgId, role }, token, { publish });
  (await cookies()).delete(COOKIE);
  if (r.published) redirect(`/app/ausschreibungen/${r.tenderIds[0]}?eingestellt=1`);
  redirect(`/app/neu/${r.draftId}?schritt=review&uebernommen=1`);
}

const RegisterSchema = z.object({
  customerType: z.enum(["private", "business"]),
  name: z.string().trim().min(2, "Bitte Ihren Namen angeben."),
  email: z.string().trim().email("Bitte eine gültige E-Mail-Adresse angeben."),
  phone: z.string().trim().max(40).optional(),
  password: z.string().min(10, "Mindestens 10 Zeichen."),
  company: z.string().trim().optional(),
  privacy: z.literal("on", { message: "Bitte der Datenschutzerklärung und den Nutzungsbedingungen zustimmen." }),
  publish: z.string().optional(),
});

export async function guestRegisterAction(_: FormState, fd: FormData): Promise<FormState> {
  const token = await guestToken();
  const g = await findGuestDraft(token);
  if (!token || !g || g.status !== "open") return { error: "Ihr Entwurf wurde nicht gefunden oder ist abgelaufen. Bitte beginnen Sie neu." };
  const parsed = RegisterSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { fieldErrors: Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])) };
  const d = parsed.data;
  if (d.customerType === "business" && (!d.company || d.company.length < 2)) return { fieldErrors: { company: "Bitte den Firmennamen angeben." } };
  const issues = await guestIssues(g.data as GuestData);
  if (issues.length) return { error: `Bitte ergänzen Sie noch: ${issues[0].message}` };
  const email = d.email.toLowerCase();
  if (!rateLimit(`register:${email}`, 5, 60 * 60_000) || !rateLimit(`register:ip:${await clientIp()}`, 20, 60 * 60_000)) return { error: "Zu viele Versuche. Bitte später erneut versuchen." };
  if (await db.query.users.findFirst({ where: eq(schema.users.email, email) })) return { fieldErrors: { email: "Für diese E-Mail besteht bereits ein Zugang. Bitte melden Sie sich rechts an." } };
  const place = (g.data as GuestData).place!;
  const c = centroidForPostalCode(place.postalCode!);
  const orgName = d.customerType === "business" ? d.company! : `${d.name} (privat)`;
  let ids: { userId: string; orgId: string };
  try {
    ids = await db.transaction(async (tx) => {
      const [u] = await tx.insert(schema.users).values({ email, name: d.name, phone: d.phone || null, passwordHash: await bcrypt.hash(d.password, 12) }).returning();
      let slug = slugify(orgName) || "kunde";
      if (await tx.query.organizations.findFirst({ where: eq(schema.organizations.slug, slug) })) slug = `${slug}-${u.id.slice(0, 6)}`;
      const [o] = await tx.insert(schema.organizations).values({ name: orgName, slug, kind: "client", postalCode: place.postalCode!, city: place.city!, lat: c ? String(c[0]) : null, lng: c ? String(c[1]) : null }).returning();
      await tx.insert(schema.organizationMembers).values({ organizationId: o.id, userId: u.id, role: "owner" });
      await tx.insert(schema.subscriptions).values({ organizationId: o.id, plan: "free" });
      await audit(tx, { orgId: o.id, userId: u.id, action: "auth.registered", entity: "organization", entityId: o.id, data: { via: "guest_draft", customerType: d.customerType } });
      return { userId: u.id, orgId: o.id };
    });
  } catch (e) { console.error(e); return { error: "Das Konto konnte nicht angelegt werden. Bitte erneut versuchen." }; }
  await createSession(ids.userId, ids.orgId);
  try { return await finish(ids.userId, ids.orgId, "owner", token, d.publish === "on"); }
  catch (e) {
    if (e instanceof AppError) redirect(`/app/neu?hinweis=${encodeURIComponent(e.message)}`);
    throw e;
  }
}

export async function guestLoginAction(_: FormState, fd: FormData): Promise<FormState> {
  const token = await guestToken();
  const g = await findGuestDraft(token);
  if (!token || !g || g.status !== "open") return { error: "Ihr Entwurf wurde nicht gefunden oder ist abgelaufen. Bitte beginnen Sie neu." };
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  if (isLimited(`login:${email}`, 10)) return { error: "Zu viele Anmeldeversuche. Bitte in 10 Minuten erneut versuchen." };
  const issues = await guestIssues(g.data as GuestData);
  if (issues.length) return { error: `Bitte ergänzen Sie noch: ${issues[0].message}` };
  const user = await db.query.users.findFirst({ where: eq(schema.users.email, email) });
  if (!user?.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
    rateLimit(`login:${email}`, 10, 10 * 60_000);
    return { error: "E-Mail oder Passwort ist falsch." };
  }
  clearLimit(`login:${email}`);
  const members = await db.query.organizationMembers.findMany({ where: eq(schema.organizationMembers.userId, user.id) });
  const m = members.find((x) => can(x.role, "tender.manage")) ?? members[0];
  if (!m) return { error: "Ihr Zugang ist keinem Unternehmen zugeordnet." };
  const org = await db.query.organizations.findFirst({ where: eq(schema.organizations.id, m.organizationId) });
  if (org && !["client", "both", "platform"].includes(org.kind)) return { error: "Mit diesem Zugang (Handwerksbetrieb bzw. Bank) können keine Aufträge eingestellt werden. Bitte registrieren Sie sich als Auftraggeber." };
  await createSession(user.id, m.organizationId);
  await audit(db, { orgId: m.organizationId, userId: user.id, action: "auth.login", entity: "user", entityId: user.id });
  try { return await finish(user.id, m.organizationId, m.role, token, fd.get("publish") === "on"); }
  catch (e) {
    if (e instanceof AppError) redirect(`/app/neu?hinweis=${encodeURIComponent(e.message)}`);
    throw e;
  }
}

/** Angemeldete Nutzer, die (z. B. in einem zweiten Tab) noch einen Gastentwurf haben, können ihn übernehmen. */
export async function guestClaimAsUserAction() {
  const s = await getSession();
  const token = await guestToken();
  if (!s || !token) redirect("/auftrag-erstellen");
  return finish(s.id, s.org.id, s.role, token, false);
}
