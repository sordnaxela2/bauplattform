import { test, expect, type Page } from "@playwright/test";
import { as, isoIn, USERS, waitSaved } from "./helpers";

/**
 * Vollständiger Phase-1-Flow für ein Gewerk (Trockenbau):
 * Projekt → Gewerk → Fragenkatalog → LV → Veröffentlichen → Angebote (2 Bieter) → Preisspiegel → Vergabe →
 * Nachtrag → Abschlagsrechnung → mehrstufige Freigabe (4 Augen) → Zahlung erfassen → Controlling → Bankreport.
 */
test.describe.configure({ mode: "serial" });
const state: { tenderId?: string; contractId?: string; invoiceId?: string; projectName: string } = { projectName: `E2E Büroausbau ${Date.now().toString().slice(-6)}` };

async function answerVisibleQuestions(page: Page) {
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
  await waitSaved(page);
}

test("Auftraggeber erstellt und veröffentlicht eine Trockenbau-Ausschreibung", async ({ browser }) => {
  const page = await as(browser, USERS.client);
  await page.goto("/app/neu?gewerk=trockenbau");
  await expect(page.getByText("Gewählte Leistung")).toBeVisible();
  await page.getByRole("button", { name: "Geführt starten" }).click();
  await page.waitForURL(/\/app\/neu\/[0-9a-f-]{36}/);

  // Vorhaben
  await page.getByRole("button", { name: /^Umbau/ }).click();
  await page.getByRole("button", { name: /^Bürogebäude/ }).click();
  await waitSaved(page);
  await page.getByRole("button", { name: "Weiter", exact: true }).click();
  // Projekt
  await page.getByRole("button", { name: /^Neues Projekt anlegen/ }).click();
  await waitSaved(page);
  await page.getByRole("button", { name: "Weiter", exact: true }).click();
  // Gewerke: Trockenbau vorausgewählt
  await expect(page.getByRole("button", { name: /Trockenbau ×/ })).toBeVisible();
  await page.getByRole("button", { name: "Weiter", exact: true }).click();
  // Fragen
  await expect(page.getByRole("heading", { name: "Fragen zum Auftrag" })).toBeVisible();
  await answerVisibleQuestions(page);
  await page.getByRole("button", { name: "Weiter", exact: true }).click();
  // Projektdaten
  await page.getByLabel("Projektname").fill(state.projectName);
  await page.getByLabel("Straße und Hausnummer").fill("Teststraße 1");
  await page.getByLabel("PLZ").fill("40210");
  await page.getByLabel("Ort").fill("Düsseldorf");
  await page.getByLabel("Angebotsfrist").fill(isoIn(14));
  await page.getByLabel("Ausführung ab").fill(isoIn(30));
  await page.getByLabel("Ausführung bis").fill(isoIn(75));
  await page.getByLabel("Beschreibung für Anbieter").fill("Neue Trennwände und Abhangdecken im 2. OG. Testdaten (E2E).");
  await waitSaved(page);
  await page.getByRole("button", { name: "Weiter", exact: true }).click();
  // Unterlagen: Datei-Upload mit Magic-Byte-Prüfung (PNG)
  const png = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000", "hex");
  await page.locator('input[type="file"]').setInputFiles({ name: "grundriss.png", mimeType: "image/png", buffer: png });
  await page.getByRole("button", { name: /Hochladen/ }).click();
  await expect(page.getByRole("link", { name: "grundriss.png" })).toBeVisible();
  // Gefälschte Datei wird abgelehnt
  await page.locator('input[type="file"]').setInputFiles({ name: "plan.pdf", mimeType: "application/pdf", buffer: Buffer.from("<html><script>alert(1)</script>") });
  await page.getByRole("button", { name: /Hochladen/ }).click();
  await expect(page.getByText(/passt nicht zur Dateiendung/)).toBeVisible();
  await page.getByRole("button", { name: "Weiter", exact: true }).click();
  // LV
  await page.getByRole("button", { name: "LV aus Antworten erstellen" }).click();
  await expect(page.getByText(/Positionen in/)).toBeVisible();
  await page.getByRole("button", { name: "Weiter", exact: true }).click();
  // Bedingungen
  await page.getByLabel("Sicherheitseinbehalt (%)").fill("5");
  await page.getByText("Ich habe die Bedingungen geprüft").click();
  await waitSaved(page);
  await page.getByRole("button", { name: "Weiter", exact: true }).click();
  // Veröffentlichung
  await page.getByRole("button", { name: /^Öffentliche Ausschreibung/ }).click();
  await page.getByLabel(/Betriebe per E-Mail einladen/).fill("angebot@trockenbau-test.example");
  await waitSaved(page);
  await page.getByRole("button", { name: "Weiter", exact: true }).click();
  // Prüfen
  await expect(page.getByRole("heading", { name: "Prüfen und veröffentlichen" })).toBeVisible();
  await page.getByRole("button", { name: "Ausschreibung veröffentlichen" }).click();
  await page.getByRole("button", { name: "Jetzt veröffentlichen" }).click();
  await page.waitForURL(/\/app\/ausschreibungen\/[0-9a-f-]{36}/);
  state.tenderId = page.url().match(/ausschreibungen\/([0-9a-f-]{36})/)![1];
  await expect(page.getByText("Veröffentlicht").first()).toBeVisible();
  await expect(page.getByText("angebot@trockenbau-test.example")).toBeVisible();
  await page.context().close();
});

async function submitBid(browser: import("@playwright/test").Browser, email: string, price: string) {
  const page = await as(browser, email);
  await page.goto(`/app/angebote/${state.tenderId}`);
  const inputs = page.locator('input[aria-label^="Einheitspreis"]');
  const n = await inputs.count();
  expect(n).toBeGreaterThan(3);
  for (let i = 0; i < n; i++) await inputs.nth(i).fill(price);
  await page.getByLabel("Bindefrist bis").fill(isoIn(60));
  await page.getByRole("button", { name: "Angebot verbindlich abgeben" }).click();
  await page.getByRole("button", { name: "Verbindlich abgeben" }).click();
  await expect(page.getByText("Angebot verbindlich abgegeben.")).toBeVisible();
  await page.context().close();
}

test("Zwei Handwerksbetriebe geben Angebote ab", async ({ browser }) => {
  await submitBid(browser, USERS.schneider, "48,50");
  await submitBid(browser, USERS.kaya, "41,90");
});

test("Preisspiegel und Vergabe mit Vergabevermerk", async ({ browser }) => {
  const page = await as(browser, USERS.client);
  await page.goto(`/app/ausschreibungen/${state.tenderId}/preisspiegel`);
  await expect(page.getByText("Rang 1")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Innenausbau Kaya & Söhne" })).toBeVisible();
  await page.getByText("Auftrag an Innenausbau Kaya & Söhne vergeben …").click();
  await page.getByRole("button", { name: "Verbindlich vergeben" }).click();
  await page.waitForURL(/\/app\/auftraege\/[0-9a-f-]{36}/);
  state.contractId = page.url().match(/auftraege\/([0-9a-f-]{36})/)![1];
  await expect(page.getByText("Auftrag vergeben")).toBeVisible();
  await expect(page.getByText(/V1: Beauftragung/)).toBeVisible();
  await page.context().close();
});

test("Auftragnehmer stellt Nachtrag und Abschlagsrechnung", async ({ browser }) => {
  const page = await as(browser, USERS.kaya);
  await page.goto(`/app/auftraege/${state.contractId}`);
  await page.getByText("Nachtrag stellen …").click();
  await page.getByLabel("Titel").fill("Zusätzliche Vorsatzschale Treppenhaus");
  await page.getByLabel("Leistungsbeschreibung").fill("Vorsatzschale CW 50, einlagig, Q2.");
  await page.getByLabel(/Begründung/).fill("Anordnung Bauleitung vom Vortag.");
  await page.getByLabel("Menge", { exact: true }).fill("25");
  await page.getByLabel("Einheitspreis netto (€)").fill("38,00");
  await page.getByRole("button", { name: "Nachtrag einreichen" }).click();
  await expect(page.getByText("Nachtrag eingereicht.")).toBeVisible();
  await expect(page.getByText("N1: Zusätzliche Vorsatzschale Treppenhaus")).toBeVisible();

  await page.getByRole("button", { name: "Abschlagsrechnung erstellen" }).click();
  await page.waitForURL(/\/app\/rechnungen\/[0-9a-f-]{36}/);
  state.invoiceId = page.url().match(/rechnungen\/([0-9a-f-]{36})/)![1];
  await page.getByLabel("Leistungszeitraum von").fill(isoIn(-30));
  await page.getByLabel(/^bis/).fill(isoIn(-1));
  await page.getByRole("button", { name: "Fertigstellung in %" }).click();
  const inputs = page.locator('input[aria-label^="Kumuliert"]');
  const n = await inputs.count();
  for (let i = 0; i < n; i++) await inputs.nth(i).fill("50");
  await page.getByRole("button", { name: "Neu berechnen & speichern" }).click();
  await expect(page.getByText("Sicherheitseinbehalt 5 %")).toBeVisible();
  await expect(page.getByText("Rechnungsbetrag brutto")).toBeVisible();
  await page.getByRole("button", { name: "Rechnung einreichen" }).click();
  await page.getByRole("button", { name: "Verbindlich einreichen" }).click();
  await expect(page.getByText(/^RE-\d{4}-\d{5}$/).or(page.getByText(/Abschlagsrechnung Nr\. 1 RE-/))).toBeVisible();
  await expect(page.getByText("festgeschrieben", { exact: true })).toBeVisible();
  await page.context().close();
});

test("Auftraggeber genehmigt Nachtrag, prüft Rechnung mehrstufig und erfasst Zahlung", async ({ browser }) => {
  const anna = await as(browser, USERS.client);
  await anna.goto(`/app/auftraege/${state.contractId}`);
  await anna.getByRole("button", { name: "Genehmigen" }).click();
  await expect(anna.getByText(/V2: Nachtrag N1 genehmigt/)).toBeVisible();

  const markus = await as(browser, USERS.site);
  await markus.goto(`/app/rechnungen/${state.invoiceId}`);
  await expect(markus.getByText("Alle Einheitspreise entsprechen dem Vertrag")).toBeVisible();
  await markus.getByRole("button", { name: "Prüfung bestätigen" }).click();
  await expect(markus.getByText("Sachlich geprüft").first()).toBeVisible();

  const sabine = await as(browser, USERS.commercial);
  await sabine.goto(`/app/rechnungen/${state.invoiceId}`);
  await sabine.getByRole("button", { name: "Prüfung bestätigen" }).click();
  await expect(sabine.getByText("Kaufm. geprüft").first()).toBeVisible();
  // Vier-Augen-Prinzip: dieselbe Person darf nicht freigeben
  await sabine.getByRole("button", { name: /Zahlung über .* freigeben/ }).click();
  await expect(sabine.getByText(/Vier-Augen-Prinzip/)).toBeVisible();

  await anna.goto(`/app/rechnungen/${state.invoiceId}`);
  await anna.getByRole("button", { name: /Zahlung über .* freigeben/ }).click();
  await expect(anna.getByText("Zahlung freigegeben").first()).toBeVisible();

  await sabine.goto(`/app/rechnungen/${state.invoiceId}`);
  await sabine.getByRole("button", { name: "Erfolgte Zahlung erfassen" }).click();
  await expect(sabine.getByText("Bezahlt").first()).toBeVisible();
  await Promise.all([anna.context().close(), markus.context().close(), sabine.context().close()]);
});

test("Baukosten aktualisiert und Bankreport exportierbar", async ({ browser }) => {
  const page = await as(browser, USERS.client);
  await page.goto("/app/projekte");
  await page.getByRole("link", { name: new RegExp(state.projectName) }).click();
  await expect(page.getByRole("heading", { name: state.projectName })).toBeVisible();
  await expect(page.getByText(/Ohne Budgetzeile/)).toBeVisible(); // neuer Vertrag ohne Budget → sichtbare Abweichung
  // Budgetzeile anlegen
  await page.getByLabel("Neue Budgetzeile").fill("Trockenbau");
  await page.getByLabel("Gewerk (für Zuordnung)").selectOption({ label: "Trockenbau" });
  await page.getByLabel("Budget netto (€)").fill("60.000");
  await page.getByRole("button", { name: "Hinzufügen" }).click();
  await expect(page.getByText(/Ohne Budgetzeile/)).toHaveCount(0);
  const projectId = page.url().match(/projekte\/([0-9a-f-]{36})/)![1];
  const res = await page.request.get(`/api/bankreport/${projectId}`);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("spreadsheetml");
  expect((await res.body()).subarray(0, 2).toString()).toBe("PK");
  await page.context().close();
});
