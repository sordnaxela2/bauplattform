import { NextResponse, type NextRequest } from "next/server";
import { authenticateApiToken } from "@/modules/apitokens/service";
import { handleRpc, type McpContext } from "@/modules/mcp/server";

export const dynamic = "force-dynamic";

/**
 * MCP-Endpunkt (Streamable HTTP, zustandslos, nur JSON-Antworten).
 * Einrichtung: Claude (Einstellungen → Konnektoren → eigenen Konnektor hinzufügen) bzw. ChatGPT (Apps/Konnektoren)
 * mit der URL https://<host>/api/mcp. Optional: Authorization: Bearer bp_… für kontobezogene Werkzeuge.
 */
function baseUrl(req: NextRequest) {
  return (process.env.PUBLIC_BASE_URL || req.nextUrl.origin).replace(/\/$/, "");
}

export async function POST(req: NextRequest) {
  const auth = req.headers.get("authorization");
  let actor: McpContext["actor"] = null;
  if (auth) {
    const m = auth.match(/^Bearer\s+(\S+)$/i);
    actor = m ? await authenticateApiToken(m[1]) : null;
    if (!actor) {
      return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "Ungültiger oder widerrufener Schlüssel." } }, { status: 401, headers: { "WWW-Authenticate": 'Bearer realm="bauplattform"' } });
    }
  }
  let body: unknown;
  try {
    const text = await req.text();
    if (text.length > 256_000) return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Anfrage zu groß." } }, { status: 413 });
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }
  const ctx: McpContext = { actor, baseUrl: baseUrl(req), ip: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local" };
  const msgs = Array.isArray(body) ? body.slice(0, 20) : [body];
  const out = [];
  for (const m of msgs) { const r = await handleRpc(m as never, ctx); if (r) out.push(r); }
  if (!out.length) return new NextResponse(null, { status: 202 });
  return NextResponse.json(Array.isArray(body) ? out : out[0], { headers: { "Cache-Control": "no-store" } });
}

/** Kein Server-Sent-Events-Kanal: zustandsloser Server. */
export async function GET() {
  return new NextResponse("Dieser MCP-Server unterstützt nur POST (Streamable HTTP, zustandslos).", { status: 405, headers: { Allow: "POST" } });
}
export async function DELETE() {
  return new NextResponse(null, { status: 405, headers: { Allow: "POST" } });
}
