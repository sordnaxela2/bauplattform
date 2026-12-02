import { test, expect } from "@playwright/test";
import { as, USERS } from "./helpers";

/** Buchhaltungsexporte: DATEV, XRechnung, SEPA, Freistellungsbescheinigung, Mandantentrennung. */
test.describe("Buchhaltung & Exporte", () => {
  test("Bauträger lädt DATEV-Buchungsstapel und XRechnung herunter", async ({ browser }) => {
    const page = await as(browser, USERS.client);
    await page.goto("/app/buchhaltung");
    await expect(page.getByRole("heading", { name: "Buchhaltung & Exporte" })).toBeVisible();
    const year = new Date().getFullYear();
    await page.fill('input[name="from"]', `${year}-01-01`);
    await page.fill('input[name="to"]', `${year}-12-31`);
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "DATEV-Datei herunterladen" }).click()]);
    expect(dl.suggestedFilename()).toMatch(/^EXTF_Buchungsstapel_Eingang_/);
    const csv = Buffer.concat(await (await dl.createReadStream()).toArray()).toString("latin1");
    const lines = csv.trim().split("\r\n");
    expect(lines[0]).toMatch(/^"EXTF";700;21;"Buchungsstapel";13;/);
    expect(lines[1]).toMatch(/^Umsatz \(ohne Soll\/Haben-Kz\);Soll\/Haben-Kennzeichen/);
    expect(lines.length).toBeGreaterThan(2);
    expect(lines[2]).toMatch(/^\d+,\d{2};"S";"EUR";;;;3100;7\d{4};"";/); // Bauträger ohne Vorsteuerabzug: kein BU-Schlüssel
    await page.goto("/app/buchhaltung");
    await expect(page.getByRole("cell", { name: /EXTF_Buchungsstapel_Eingang/ }).first()).toBeVisible();

    await page.goto("/app/rechnungen?sicht=eingang");
    await page.locator('a[href^="/app/rechnungen/"]').first().click();
    const link = page.getByRole("link", { name: "XRechnung (XML) herunterladen" });
    await expect(link).toBeVisible();
    const href = await link.getAttribute("href");
    const res = await page.request.get(href!);
    expect(res.status()).toBe(200);
    const xml = await res.text();
    expect(xml).toContain("urn:xeinkauf.de:kosit:xrechnung_3.0");
    expect(xml).toMatch(/<cbc:InvoiceTypeCode>87[57]<\/cbc:InvoiceTypeCode>/);

    // Fremde Organisation sieht die Rechnung nicht (404 statt 403)
    const bank = await as(browser, USERS.bank);
    expect((await bank.request.get(href!)).status()).toBe(404);
  });

  test("Zahlungen: SEPA-Datei für freigegebene Rechnungen", async ({ browser }) => {
    const page = await as(browser, USERS.client);
    // Kaufmännisch geprüfte Rechnung zur Zahlung freigeben (Inhaberin, nicht die kaufmännische Prüferin)
    await page.goto("/app/rechnungen?sicht=eingang");
    const hrefs = await page.locator('a[href^="/app/rechnungen/"]').evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute("href")!))]);
    for (const h of hrefs) {
      await page.goto(h);
      const release = page.getByRole("button", { name: /^Zahlung über .* freigeben$/ });
      if (await release.count()) { await release.click(); await expect(page.getByText("Zahlungsfreigabe").first()).toBeVisible(); break; }
    }
    await page.goto("/app/zahlungen");
    const button = page.getByRole("button", { name: /SEPA-Datei/ });
    await expect(button).toBeVisible();
    const checked = page.locator('input[name="request"]:checked');
    if (!(await checked.count())) await page.locator('input[name="request"]:not([disabled])').first().check();
    const [dl] = await Promise.all([page.waitForEvent("download"), button.click()]);
    const xml = Buffer.concat(await (await dl.createReadStream()).toArray()).toString("utf8");
    expect(xml).toContain("pain.001.001.09");
    expect(xml).toMatch(/<CtrlSum>\d+\.\d{2}<\/CtrlSum>/);
  });

  test("Handwerker hinterlegt Freistellungsbescheinigung", async ({ browser }) => {
    const page = await as(browser, USERS.kaya);
    await page.goto("/app/profil");
    const panel = page.locator("section, div").filter({ has: page.getByText("Freistellungsbescheinigung (§ 48b EStG)", { exact: true }) }).last();
    await expect(panel.getByText("gültig", { exact: true }).first()).toBeVisible();
    await page.fill('input[name="certificateNo"]', "E2E-4711");
    await page.fill('input[name="taxOffice"]', "Finanzamt Köln-Mitte");
    await page.fill('input[name="validFrom"]', "2027-01-01");
    await page.fill('input[name="validUntil"]', "2029-12-31");
    await page.getByRole("button", { name: "Bescheinigung hinzufügen" }).click();
    await expect(page.getByText("Nr. E2E-4711 · Finanzamt Köln-Mitte")).toBeVisible();
  });
});
