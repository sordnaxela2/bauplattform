import { expect, type Page, type Browser } from "@playwright/test";

export const PW = "demo1234";
export const USERS = {
  client: "anna.bauer@demo.bau", site: "markus.klein@demo.bau", commercial: "sabine.wolf@demo.bau",
  schneider: "info@schneider.demo.bau", kaya: "kontakt@kaya.demo.bau", bank: "kredit@musterbank.demo.bau", admin: "admin@demo.bau",
};

export async function login(page: Page, email: string) {
  await page.context().clearCookies();
  await page.goto("/login");
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', PW);
  await Promise.all([page.waitForURL(/\/app/), page.click('button[type="submit"]')]);
}

export async function as(browser: Browser, email: string) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await login(page, email);
  return page;
}

export const isoIn = (days: number) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

export async function waitSaved(page: Page) {
  await expect(page.getByRole("status").filter({ hasText: /^Gespeichert/ }).first()).toBeVisible();
}
