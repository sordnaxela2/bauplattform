import { test, expect } from "@playwright/test";
import { execSync } from "node:child_process";
import { as, USERS } from "./helpers";

const DB = process.env.DATABASE_URL ?? "postgres://bau:bau@localhost:5432/bauplattform";
const q = (s: string) => execSync(`psql "${DB}" -Atc "${s}"`).toString().trim().split("\n").filter(Boolean);

test("Mandantentrennung und Rollenrechte", async ({ browser }) => {
  const clientTender = q("select t.id from tenders t join organizations o on o.id=t.organization_id where o.slug='rheinwerk' limit 1")[0];
  const clientProject = q("select p.id from projects p join organizations o on o.id=p.organization_id where o.slug='rheinwerk' limit 1")[0];
  const foreignContract = q("select c.id from contracts c join organizations o on o.id=c.contractor_org_id where o.slug='bau-meyer' limit 1")[0];
  const foreignInvoice = q("select i.id from invoices i join organizations o on o.id=i.issuer_org_id where o.slug='bau-meyer' and i.status <> 'draft' limit 1")[0];
  const draftTender = q("select t.id from tenders t where t.status='draft' limit 1")[0];
  const noAccessProject = q("select p.id from projects p where p.id not in (select project_id from financing_facilities where bank_access_granted) limit 1")[0];

  // Anonym → Login
  const anon = await (await browser.newContext()).newPage();
  await anon.goto("/app/projekte");
  await expect(anon).toHaveURL(/\/login/);
  expect((await anon.request.get(`/api/bankreport/${clientProject}`)).status()).toBe(401);
  if (draftTender) expect((await anon.goto(`/auftraege/${draftTender}`))!.status()).toBe(404);

  // Handwerker sieht keine fremden Auftraggeber-Daten
  const hw = await as(browser, USERS.schneider);
  expect((await hw.goto(`/app/ausschreibungen/${clientTender}`))!.status()).toBe(404);
  expect((await hw.goto(`/app/projekte/${clientProject}`))!.status()).toBe(404);
  expect((await hw.goto(`/app/auftraege/${foreignContract}`))!.status()).toBe(404);
  expect((await hw.goto(`/app/rechnungen/${foreignInvoice}`))!.status()).toBe(404);
  expect((await hw.request.get(`/api/bankreport/${clientProject}`)).status()).toBe(404);
  expect((await hw.goto("/app/admin"))!.status()).toBe(404);

  // Bank nur mit Freigabe
  const bank = await as(browser, USERS.bank);
  expect((await bank.goto(`/app/bank/${noAccessProject}`))!.status()).toBe(404);
  expect((await bank.request.get(`/api/bankreport/${noAccessProject}`)).status()).toBe(404);

  // Bauleitung (site_manager) darf nicht vergeben und keine Ausschreibung anlegen
  const site = await as(browser, USERS.site);
  const withBids = q("select t.id from tenders t join organizations o on o.id=t.organization_id where o.slug='rheinwerk' and t.status='published' and exists (select 1 from bids b where b.tender_id=t.id and b.status='submitted') limit 1")[0];
  if (withBids) {
    await site.goto(`/app/ausschreibungen/${withBids}/preisspiegel`);
    await expect(site.getByText(/vergeben …$/)).toHaveCount(0);
  }
  const r = await site.goto("/app/neu");
  expect(r!.status()).toBeGreaterThanOrEqual(400);
  await Promise.all([anon.context().close(), hw.context().close(), bank.context().close(), site.context().close()]);
});

test("Login-Sperre greift nur bei Fehlversuchen", async ({ page }) => {
  for (let i = 0; i < 10; i++) {
    await page.goto("/login");
    await page.fill('input[name="email"]', "niemand@example.test");
    await page.fill('input[name="password"]', "falsch-falsch");
    await page.click('button[type="submit"]');
    await expect(page.getByText(/falsch|Zu viele/)).toBeVisible();
  }
  await page.goto("/login");
  await page.fill('input[name="email"]', "niemand@example.test");
  await page.fill('input[name="password"]', "falsch-falsch");
  await page.click('button[type="submit"]');
  await expect(page.getByText(/Zu viele Anmeldeversuche/)).toBeVisible();
});
