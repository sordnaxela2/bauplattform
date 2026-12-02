import { test, expect, type Page } from "@playwright/test";
import { as, USERS } from "./helpers";

async function createKey(page: Page, name: string, uncheck: string[] = []) {
  await page.goto("/app/api-zugang");
  await page.fill('input[name="name"]', name);
  for (const s of uncheck) await page.locator(`input[name="scopes"][value="${s}"]`).uncheck();
  await page.getByRole("button", { name: "Schlüssel erstellen" }).click();
  const msg = page.getByRole("status").filter({ hasText: "Schlüssel erstellt" });
  await expect(msg).toBeVisible();
  return (await msg.textContent())!.match(/bpk_[A-Za-z0-9_-]{32}/)![0];
}

test("API: Bauträger ruft Angebote eines Zeitraums ab, Mandantentrennung und Widerruf", async ({ browser }) => {
  const page = await as(browser, USERS.client);
  const key = await createKey(page, "E2E ERP");
  const h = { authorization: `Bearer ${key}` };
  const api = page.request;

  expect((await api.get("/api/v1/bids")).status()).toBe(401);
  const me = await (await api.get("/api/v1/me", { headers: h })).json();
  expect(me.organization.name).toMatch(/Rheinwerk/);
  expect((await api.get("/api/v1/projects", { headers: h })).status()).toBe(403); // read:projects nicht gewählt

  const year = new Date().getFullYear();
  const res = await api.get(`/api/v1/bids?submitted_from=${year - 1}-01-01&submitted_to=${year}-12-31&limit=2`, { headers: h });
  expect(res.status()).toBe(200);
  const page1 = await res.json();
  expect(page1.data.length).toBe(2);
  expect(page1.data[0]).toMatchObject({ status: expect.any(String), net_total_cents: expect.any(Number), currency: "EUR" });
  expect(page1.next_cursor).toBeTruthy();
  const page2 = await (await api.get(`/api/v1/bids?submitted_from=${year - 1}-01-01&limit=2&cursor=${page1.next_cursor}`, { headers: h })).json();
  expect(page2.data[0].id).not.toBe(page1.data[0].id);
  const empty = await (await api.get(`/api/v1/bids?submitted_from=${year + 5}-01-01`, { headers: h })).json();
  expect(empty.data).toEqual([]);
  expect((await api.get("/api/v1/bids?submitted_from=gestern", { headers: h })).status()).toBe(400);

  const detail = await (await api.get(`/api/v1/bids/${page1.data[0].id}`, { headers: h })).json();
  expect(detail.items.length).toBeGreaterThan(0);

  const tenders = await (await api.get("/api/v1/tenders", { headers: h })).json();
  const tenderId = tenders.data[0].id;
  const invoices = await (await api.get("/api/v1/invoices", { headers: h })).json();
  expect(invoices.data.length).toBeGreaterThan(0);
  const xr = await api.get(`/api/v1/invoices/${invoices.data[0].id}/xrechnung`, { headers: h });
  expect(xr.status()).toBe(200);
  expect(await xr.text()).toContain("xrechnung_3.0");

  // Handwerker-Schlüssel sieht die Ausschreibung des Bauträgers nicht
  const contractor = await as(browser, USERS.kaya);
  const cKey = await createKey(contractor, "E2E Handwerker");
  expect((await contractor.request.get(`/api/v1/tenders/${tenderId}`, { headers: { authorization: `Bearer ${cKey}` } })).status()).toBe(404);
  expect((await contractor.request.get(`/api/v1/invoices/${invoices.data[0].id}`, { headers: { authorization: `Bearer ${cKey}` } })).status()).toBe(404);

  // Widerruf sperrt sofort
  await page.goto("/app/api-zugang");
  const row = page.locator("li").filter({ hasText: "E2E ERP" });
  await row.getByRole("button", { name: "Widerrufen" }).click();
  await row.getByRole("button", { name: "Bestätigen" }).click();
  await expect(row.getByText("widerrufen", { exact: true })).toBeVisible();
  expect((await api.get("/api/v1/me", { headers: h })).status()).toBe(401);
});

test("API: OpenAPI-Beschreibung ist öffentlich abrufbar", async ({ request }) => {
  const spec = await (await request.get("/api/v1/openapi.json")).json();
  expect(spec.openapi).toBe("3.1.0");
  expect(spec.paths["/bids"]).toBeTruthy();
});
