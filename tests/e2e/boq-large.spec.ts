import { test, expect } from "@playwright/test";
import { as, USERS } from "./helpers";

/** LV mit 520 Positionen: Excel-Einfügen, Darstellung, Mehrfachauswahl, Duplizieren, Löschen, Verschieben, Export. */
test("LV mit über 500 Positionen bleibt bedienbar", async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await as(browser, USERS.client);
  await page.goto("/app/neu?gewerk=trockenbau");
  await page.getByRole("button", { name: "Professionell starten" }).click();
  await page.waitForURL(/\/app\/neu\/[0-9a-f-]{36}/);
  await page.getByRole("button", { name: "Leistungsverzeichnis" }).click();
  await page.getByRole("button", { name: "LV aus Antworten erstellen" }).click();
  await page.getByRole("link", { name: "LV bearbeiten" }).click();
  await page.waitForURL(/\/app\/lv\/[0-9a-f-]{36}/);

  const lines = ["OZ\tKurztext\tMenge\tEinheit\tEP"];
  for (let s = 1; s <= 13; s++) {
    lines.push(`${String(s).padStart(2, "0")}\tBauabschnitt ${s}\t\t\t`);
    for (let i = 1; i <= 40; i++) lines.push(`${s}.${i}\tMetallständerwand CW 75 Abschnitt ${s} Pos ${i}\t${(i * 1.25).toFixed(2).replace(".", ",")}\tm2\t${(40 + i).toString()},50`);
  }
  await page.getByRole("button", { name: "Excel einfügen" }).click();
  await page.locator("textarea").first().fill(lines.join("\n"));
  await page.getByRole("button", { name: "Vorschau" }).click();
  const t0 = Date.now();
  await page.getByRole("button", { name: /520 Positionen in 13 Titeln übernehmen/ }).click();
  await expect(page.getByText(/5\d\d Positionen · \d+ Titel/)).toBeVisible({ timeout: 60_000 });
  const importMs = Date.now() - t0;
  console.log(`Import + Neurendern von 520 Positionen: ${importMs} ms`);
  expect(importMs).toBeLessThan(20_000);
  const rows = page.locator('input[aria-label^="Position "][type="checkbox"]');
  expect(await rows.count()).toBeGreaterThan(500);

  // Suche
  await page.getByLabel("Positionen durchsuchen").fill("Abschnitt 7 Pos 1");
  expect(await rows.count()).toBeLessThan(20);
  await page.getByLabel("Positionen durchsuchen").fill("");

  // Mehrfachauswahl → duplizieren → löschen
  const before = await rows.count();
  for (let i = 0; i < 5; i++) await rows.nth(10 + i).check();
  await page.getByRole("button", { name: "Duplizieren" }).click();
  await expect.poll(() => rows.count(), { timeout: 30_000 }).toBe(before + 5);
  for (let i = 0; i < 10; i++) await rows.nth(20 + i).check();
  await page.getByRole("button", { name: "Löschen", exact: true }).click();
  await page.getByRole("button", { name: "Ja" }).click();
  await expect.poll(() => rows.count(), { timeout: 30_000 }).toBe(before - 5);

  // Inline-Bearbeitung mit deutschem Zahlenformat
  await page.locator("tbody tr").filter({ hasText: "Abschnitt 2 Pos 3" }).first().locator("td").nth(4).click();
  await page.getByRole("textbox", { name: "quantity" }).fill("1.234,5");
  await page.getByRole("textbox", { name: "quantity" }).press("Enter");
  await expect(page.locator("tbody tr").filter({ hasText: "Abschnitt 2 Pos 3" }).first()).toContainText("53.700,75");

  // In anderen Titel verschieben
  await rows.nth(0).check();
  await page.getByLabel("In Titel verschieben").selectOption({ index: 3 });
  await expect(page.getByText("Mehrfachauswahl über Kontrollkästchen")).toBeVisible({ timeout: 30_000 });

  // Export
  const boqId = page.url().match(/lv\/([0-9a-f-]{36})/)![1];
  const res = await page.request.get(`/api/lv/${boqId}/export`);
  expect(res.status()).toBe(200);
  expect((await res.body()).length).toBeGreaterThan(10_000);
  await page.context().close();
});
