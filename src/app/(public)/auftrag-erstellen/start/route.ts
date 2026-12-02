import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSession } from "@/lib/session";
import { rateLimit } from "@/lib/rateLimit";
import { createGuestDraft, findGuestDraft, saveGuestDraft, setGuestDirect, type GuestData } from "@/modules/guest/service";

const SOURCES = ["startseite", "gewerk", "kategorie", "ki", "direkt", "handwerker", "betrieb"];

/**
 * Einstieg mit Vorbelegung (Leistung, PLZ, Freitext) aus Startseite, Gewerke-Seiten und Kategorien.
 * Angemeldete Auftraggeber landen im Konto-Assistenten, Gäste im öffentlichen Assistenten ohne Anmeldung.
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const gewerk = sp.get("gewerk") ?? "";
  const text = (sp.get("text") ?? "").slice(0, 4000);
  const plz = /^\d{5}$/.test(sp.get("plz") ?? "") ? sp.get("plz")! : "";
  const source = SOURCES.includes(sp.get("quelle") ?? "") ? sp.get("quelle")! : "direkt";
  const betrieb = (sp.get("betrieb") ?? "").slice(0, 120);
  const trade = gewerk ? await db.query.trades.findFirst({ where: eq(schema.trades.key, gewerk) }) : null;

  if (await getSession()) {
    const qs = new URLSearchParams();
    if (trade) qs.set("gewerk", trade.key);
    if (text) { qs.set("modus", "ai"); qs.set("text", text); }
    return NextResponse.redirect(new URL(`/app/neu${qs.size ? `?${qs}` : ""}`, req.url));
  }

  const prefill: GuestData = {};
  if (trade?.active) prefill.tradeIds = [trade.id];
  if (plz) prefill.place = { postalCode: plz };
  if (text) prefill.aiPrompt = text;
  const step = trade ? "fragen" : "leistung";
  const target = new URL(`/auftrag-erstellen${text && !trade ? "?ki=1" : ""}`, req.url);

  // Vorhandenen offenen Entwurf weiterverwenden, wenn er noch leer ist oder dieselbe Leistung betrifft
  const existingToken = req.cookies.get("bp_guest")?.value;
  const existing = await findGuestDraft(existingToken);
  if (existingToken && existing?.status === "open") {
    const d = existing.data as GuestData;
    const empty = !d.tradeIds?.length && !d.job?.description;
    const same = !!trade && d.tradeIds?.length === 1 && d.tradeIds[0] === trade.id;
    if (empty || same || (!trade && !text && !plz)) {
      if (Object.keys(prefill).length) await saveGuestDraft(existingToken, { ...prefill, place: { ...d.place, ...prefill.place } }, empty ? step : undefined);
      if (betrieb) await setGuestDirect(existingToken, betrieb);
      return NextResponse.redirect(target);
    }
  }
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!rateLimit(`guest:create:${ip}`, 30, 60 * 60_000)) return NextResponse.redirect(new URL("/auftrag-erstellen?fehler=limit", req.url));
  const { token, draft } = await createGuestDraft(source, prefill);
  if (step !== "leistung") await saveGuestDraft(token, {}, step);
  if (betrieb) await setGuestDirect(token, betrieb);
  const res = NextResponse.redirect(target);
  res.cookies.set("bp_guest", token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30 });
  void draft;
  return res;
}
