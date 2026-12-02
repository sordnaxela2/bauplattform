import { test, expect, type APIRequestContext } from "@playwright/test";
import { login, USERS } from "./helpers";

/** MCP-Server für Claude/ChatGPT: Protokoll, Werkzeuge, Übergabe-Link, persönliche Schlüssel. */
test.describe.configure({ mode: "serial" });

let id = 0;
async function rpc(request: APIRequestContext, method: string, params?: unknown, token?: string) {
  const res = await request.post("/api/mcp", {
    data: { jsonrpc: "2.0", id: ++id, method, params },
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(token ? { authorization: `Bearer ${token}` } : {}) },
  });
  return { status: res.status(), body: res.status() === 202 ? null : await res.json() };
}
const call = async (request: APIRequestContext, name: string, args: unknown, token?: string) => (await rpc(request, "tools/call", { name, arguments: args }, token)).body.result;

let handoffUrl = "";

test("Ohne Schlüssel: Leistungen suchen, Fragen lesen, Entwurf mit Einmal-Link", async ({ request }) => {
  const init = await rpc(request, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "e2e", version: "1" } });
  expect(init.body.result.serverInfo.name).toBe("bauplattform");
  expect(init.body.result.capabilities.tools).toBeTruthy();
  expect((await request.post("/api/mcp", { data: { jsonrpc: "2.0", method: "notifications/initialized" } })).status()).toBe(202);
  expect((await request.get("/api/mcp")).status()).toBe(405);

  const list = await rpc(request, "tools/list");
  expect(list.body.result.tools.map((t: { name: string }) => t.name)).toEqual(["search_services", "get_questionnaire", "create_job_draft"]);
  // Kontowerkzeuge sind ohne Schlüssel gesperrt
  expect((await call(request, "list_my_tenders", {})).isError).toBe(true);

  const s = await call(request, "search_services", { query: "Trockenbau Wände" });
  expect(s.structuredContent.services[0].service_key).toBe("trockenbau");
  expect(s.structuredContent.services[0].detailed_questionnaire).toBe(true);
  const q = await call(request, "get_questionnaire", { service_key: "trockenbau" });
  expect(q.structuredContent.questions.find((x: { key: string }) => x.key === "wall_length").unit).toBe("m");

  const bad = await call(request, "create_job_draft", { services: ["trockenbau"], description: "kurz" });
  expect(bad.isError).toBe(true);

  const r = await call(request, "create_job_draft", {
    services: ["trockenbau"],
    answers: { trockenbau: { services: ["walls"], wall_length: "9", room_height: "2.5", fire_protection: "erfunden", unbekannt: 1 } },
    title: "Zwei Trennwände im DG",
    description: "Im Dachgeschoss sollen zwei Trennwände eingezogen werden. Rückruf unter 0221 1234567. Testdaten (E2E).",
    timing: "1-3m", postal_code: "50667", city: "Köln", property_type: "einfamilienhaus",
  });
  expect(r.isError).toBeFalsy();
  expect(r.structuredContent.published).toBe(false);
  expect(r.content[0].text).toContain("Ungültige Antworten verworfen: trockenbau.fire_protection, trockenbau.unbekannt");
  handoffUrl = r.structuredContent.url;
  expect(handoffUrl).toMatch(/\/auftrag-erstellen\/fortsetzen\/[A-Za-z0-9_-]{20,}$/);
});

test("Übergabe-Link öffnet den Entwurf einmalig; KI-Werte müssen bestätigt werden", async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(new URL(handoffUrl).pathname);
  await page.waitForURL(/\/auftrag-erstellen\?aus=assistent/);
  await expect(page.getByText("Entwurf aus Ihrem KI-Assistenten")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Details: Trockenbau" })).toBeVisible();
  await expect(page.getByText("KI-Vorschlag").first()).toBeVisible();
  await page.getByRole("button", { name: "Weiter", exact: true }).click();
  await expect(page.locator('p[role="alert"]')).toContainText("KI-Vorschläge");
  await page.getByRole("button", { name: "Alle Vorschläge geprüft und bestätigt" }).click();
  await page.getByRole("button", { name: "Weiter", exact: true }).click();
  // Beschreibung: Telefonnummer wurde entfernt, Hinweis auf KI-Herkunft
  await expect(page.getByRole("heading", { name: "Beschreiben Sie Ihren Auftrag" })).toBeVisible();
  await expect(page.getByText("Von der KI vorgeschlagen")).toBeVisible();
  await expect(page.getByLabel("Beschreibung")).toHaveValue(/\[entfernt\]/);
  await ctx.close();
  // Zweiter Aufruf desselben Links: ungültig
  const ctx2 = await browser.newContext();
  const p2 = await ctx2.newPage();
  await p2.goto(new URL(handoffUrl).pathname);
  await expect(p2.getByText("Link ungültig")).toBeVisible();
  await ctx2.close();
});

test("Mit persönlichem Schlüssel: eigene Ausschreibungen, Angebote, Entwurf im Konto; Widerruf", async ({ page, request }) => {
  await login(page, USERS.client);
  await page.goto("/app/ki-assistenten");
  await page.getByLabel(/Name des Schlüssels/).fill("E2E-Test");
  await page.getByRole("button", { name: "Schlüssel erstellen" }).click();
  const token = (await page.getByTestId("api-token").textContent())!.trim();
  expect(token).toMatch(/^bp_/);

  expect((await rpc(request, "tools/list", undefined, "bp_falsch_falsch_falsch_falsch_falsch_1234")).status).toBe(401);
  const list = await rpc(request, "tools/list", undefined, token);
  expect(list.body.result.tools).toHaveLength(5);
  const mine = await call(request, "list_my_tenders", {}, token);
  expect(mine.structuredContent.tenders.length).toBeGreaterThan(0);
  const withOffers = mine.structuredContent.tenders.find((t: { offers: number }) => t.offers > 0);
  if (withOffers) {
    const offers = await call(request, "get_tender_offers", { tender: withOffers.number }, token);
    expect(offers.structuredContent.offers.length).toBe(withOffers.offers);
  }
  // Fremde Ausschreibung (anderer Auftraggeber) ist nicht abrufbar
  expect((await call(request, "get_tender_offers", { tender: "00000000-0000-0000-0000-000000000000" }, token)).isError).toBe(true);
  const d = await call(request, "create_job_draft", { services: ["maler"], description: "Drei Zimmer streichen, Wände und Decken, ca. 120 m². Testdaten (E2E).", postal_code: "40210", city: "Düsseldorf" }, token);
  expect(d.structuredContent.url).toMatch(/\/app\/neu\/[0-9a-f-]{36}/);
  await page.goto(new URL(d.structuredContent.url).pathname + new URL(d.structuredContent.url).search);
  await expect(page.getByRole("heading", { name: "Fragen zum Auftrag" })).toBeVisible();

  // Widerrufen → Zugriff sofort weg
  await page.goto("/app/ki-assistenten");
  const row = page.getByRole("listitem").filter({ hasText: "E2E-Test" }).first(); // neuester zuerst
  await row.getByRole("button", { name: "Widerrufen" }).click();
  await row.getByRole("button", { name: "Bestätigen" }).click();
  await expect(row.getByText("widerrufen", { exact: true })).toBeVisible();
  expect((await rpc(request, "tools/list", undefined, token)).status).toBe(401);
});
