import { NextResponse, type NextRequest } from "next/server";
import { redeemHandoff } from "@/modules/guest/service";
import { rateLimit } from "@/lib/rateLimit";

/** Einmal-Link aus Claude/ChatGPT: übernimmt den Entwurf in diesen Browser und öffnet den Assistenten. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!rateLimit(`handoff:${ip}`, 30, 10 * 60_000)) return NextResponse.redirect(new URL("/auftrag-erstellen?fehler=limit", req.url));
  const token = await redeemHandoff(code);
  if (!token) return NextResponse.redirect(new URL("/auftrag-erstellen?fehler=link", req.url));
  const res = NextResponse.redirect(new URL("/auftrag-erstellen?aus=assistent", req.url));
  res.cookies.set("bp_guest", token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30 });
  return res;
}
