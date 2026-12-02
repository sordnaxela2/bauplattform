import { test, expect } from "@playwright/test";
import { login, USERS } from "./helpers";

const noHorizontalScroll = async (page: import("@playwright/test").Page) => {
  const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(sw, `horizontaler Überlauf auf ${page.url()}`).toBeLessThanOrEqual(iw + 1);
};

test("Mobile: öffentliche Seiten und Auftragserstellung", async ({ page }) => {
  for (const u of ["/", "/auftraege", "/handwerker", "/preise", "/login", "/registrieren"]) { await page.goto(u); await noHorizontalScroll(page); }
  await login(page, USERS.client);
  await noHorizontalScroll(page);
  await page.getByText(/^Menü/).click();
  await expect(page.getByRole("link", { name: "Ausschreibungen" }).last()).toBeVisible();
  await page.goto("/app/neu?gewerk=trockenbau");
  await noHorizontalScroll(page);
  await page.getByRole("button", { name: "Geführt starten" }).click();
  await page.waitForURL(/\/app\/neu\/[0-9a-f-]{36}/);
  await noHorizontalScroll(page);
  await page.getByRole("button", { name: /^Umbau/ }).click();
  await expect(page.getByRole("status").filter({ hasText: /^Gespeichert/ }).first()).toBeVisible();
  for (const u of ["/app", "/app/ausschreibungen", "/app/projekte", "/app/rechnungen?sicht=eingang"]) { await page.goto(u); await noHorizontalScroll(page); }
});

test("Mobile: Handwerker findet Auftrag", async ({ page }) => {
  await login(page, USERS.schneider);
  await page.goto("/app/passend");
  await noHorizontalScroll(page);
  await page.goto("/app/angebote");
  await noHorizontalScroll(page);
});
