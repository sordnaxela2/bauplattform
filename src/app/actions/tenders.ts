"use server";
import { redirect } from "next/navigation";
import { withActor, str } from "./_util";
import { requireUserAction } from "@/lib/authz";
import { invalid } from "@/lib/errors";
import { parseEuroToCents } from "@/lib/money";
import { publishTender, closeBidding, inviteByEmail, inviteOrganization, claimInvitation, respondToInvitation } from "@/modules/tenders/service";
import { getOrCreateBid, saveBid, submitBid, withdrawBid, type BidPatch } from "@/modules/bids/service";
import { awardBid } from "@/modules/contracts/service";

export async function publishTenderAction(tenderId: string) { return withActor((a) => publishTender(a, tenderId)); }
export async function closeBiddingAction(tenderId: string) { return withActor((a) => closeBidding(a, tenderId)); }

export async function inviteEmailsAction(tenderId: string, fd: FormData) {
  return withActor(async (a) => {
    const emails = str(fd, "emails").split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean);
    if (!emails.length) throw invalid("Bitte mindestens eine E-Mail-Adresse angeben.");
    if (emails.length > 50) throw invalid("Maximal 50 Adressen auf einmal.");
    const bad = emails.filter((e) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));
    if (bad.length) throw invalid(`Ungültige Adresse(n): ${bad.join(", ")}`);
    await inviteByEmail(a, tenderId, emails);
  }, "Einladungen erstellt. Hinweis: In dieser Umgebung werden keine E-Mails versendet – sie liegen im Postausgang (Demo).");
}
export async function inviteOrgAction(tenderId: string, orgId: string, score: number) {
  return withActor((a) => inviteOrganization(a, tenderId, orgId, "recommended", score));
}

export async function awardAction(bidId: string, fd: FormData) {
  return withActor(async (a) => {
    const c = await awardBid(a, bidId, { awardNote: str(fd, "awardNote"), reverseCharge13b: fd.get("rc13b") === "on" });
    return c.id;
  });
}

// ------------------------------------------------------------------ Bieter
export async function startBidAction(tenderId: string) {
  const r = await withActor(async (a) => (await getOrCreateBid(a, tenderId)).id);
  if (r.ok) redirect(`/app/angebote/${tenderId}`);
  return r;
}

/** Speichert Angebot. Preise kommen als { boqItemId: "12,50" } (deutsches Format). */
export async function saveBidAction(bidId: string, input: { prices?: Record<string, string>; discountPct?: string; cashDiscountPct?: string; cashDiscountDays?: string; validUntil?: string; executionStart?: string; executionEnd?: string; notes?: string; deviations?: string }) {
  return withActor(async (a) => {
    const patch: BidPatch = {};
    if (input.prices) {
      patch.prices = {};
      for (const [k, v] of Object.entries(input.prices)) {
        if (!v.trim()) { patch.prices[k] = null; continue; }
        const c = parseEuroToCents(v);
        if (c == null) throw invalid(`Ungültiger Preis „${v}“.`);
        patch.prices[k] = c;
      }
    }
    const pct = (s?: string) => (s == null ? undefined : s.trim() === "" ? 0 : Math.round(Number(s.replace(",", ".")) * 100));
    const d = pct(input.discountPct), cd = pct(input.cashDiscountPct);
    if ((d !== undefined && Number.isNaN(d)) || (cd !== undefined && Number.isNaN(cd))) throw invalid("Ungültige Prozentangabe.");
    if (d !== undefined) patch.discountBp = d;
    if (cd !== undefined) patch.cashDiscountBp = cd;
    if (input.cashDiscountDays !== undefined) patch.cashDiscountDays = input.cashDiscountDays ? Number(input.cashDiscountDays) : null;
    for (const k of ["validUntil", "executionStart", "executionEnd"] as const) if (input[k] !== undefined) patch[k] = input[k] || null;
    for (const k of ["notes", "deviations"] as const) if (input[k] !== undefined) patch[k] = input[k]!.slice(0, 5000) || null;
    await saveBid(a, bidId, patch);
  });
}
export async function submitBidAction(bidId: string) { return withActor((a) => submitBid(a, bidId), "Angebot abgegeben."); }
export async function withdrawBidAction(bidId: string) { return withActor((a) => withdrawBid(a, bidId)); }

export async function respondInvitationAction(invitationId: string, accept: boolean, reason?: string) {
  return withActor((a) => respondToInvitation(a, invitationId, accept, reason));
}
export async function claimInvitationAction(token: string) {
  const user = await requireUserAction();
  const inv = await claimInvitation({ userId: user.id, orgId: user.org.id, role: user.role }, token);
  redirect(`/auftraege/${inv.tenderId}`);
}

export async function uploadTenderDocumentAction(tenderId: string, fd: FormData) {
  return withActor(async (a) => {
    const { db, schema } = await import("@/db");
    const { and, eq } = await import("drizzle-orm");
    const t = await db.query.tenders.findFirst({ where: and(eq(schema.tenders.id, tenderId), eq(schema.tenders.organizationId, a.orgId)) });
    if (!t) throw invalid("Ausschreibung nicht gefunden.");
    const { storeUpload } = await import("@/modules/documents/service");
    const files = fd.getAll("file").filter((f): f is File => f instanceof File && f.size > 0);
    if (!files.length) throw invalid("Bitte eine Datei auswählen.");
    for (const f of files.slice(0, 10)) await storeUpload(a, f, { tenderId, projectId: t.projectId, category: str(fd, "category") || "sonstiges", sharedWithBidders: fd.get("shared") !== "no" });
    if (t.status === "published") {
      const invs = await db.select().from(schema.tenderInvitations).where(eq(schema.tenderInvitations.tenderId, tenderId));
      for (const i of invs) if (i.contractorOrgId) await db.insert(schema.notifications).values({ organizationId: i.contractorOrgId, kind: "tender_update", title: `Neue Unterlagen: ${t.title}`, link: `/auftraege/${t.id}` });
    }
  }, "Hochgeladen.");
}
