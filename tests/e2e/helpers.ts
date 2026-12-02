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

/** Beantwortet alle sichtbaren Fragen (inkl. Folgefragen) mit gültigen Testwerten. */
export async function answerVisibleQuestions(page: Page, saved: () => Promise<void> = () => waitSaved(page)) {
  for (let round = 0; round < 6; round++) {
    let changed = 0;
    const sets = page.locator("fieldset");
    const n = await sets.count();
    for (let i = 0; i < n; i++) {
      const fs = sets.nth(i);
      const pressable = fs.locator("button[aria-pressed]");
      if (await pressable.count()) {
        if ((await fs.locator('button[aria-pressed="true"]').count()) === 0) { await pressable.first().click(); changed++; }
        continue;
      }
      const boxes = fs.locator('label:not(:has-text("Noch nicht bekannt")):not(:has-text("Wert ist geschätzt")) input[type="checkbox"]');
      if (await boxes.count()) {
        if ((await fs.locator('label:not(:has-text("Noch nicht bekannt")):not(:has-text("Wert ist geschätzt")) input[type="checkbox"]:checked').count()) === 0) { await boxes.first().check(); changed++; }
        continue;
      }
      const input = fs.locator("input:not([type=checkbox]), textarea").first();
      if (await input.count() && (await input.inputValue()) === "") {
        const type = await input.getAttribute("type");
        const mode = await input.getAttribute("inputmode");
        await input.fill(type === "date" ? isoIn(30) : mode === "decimal" ? "3" : "E2E-Angabe");
        await input.blur(); changed++;
      }
    }
    await page.waitForTimeout(900);
    if (!changed) break;
  }
  await saved();
}
