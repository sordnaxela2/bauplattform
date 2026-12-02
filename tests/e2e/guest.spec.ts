import { test, expect, type Page } from "@playwright/test";
import { answerVisibleQuestions, PW, USERS } from "./helpers";

/**
 * Auftrag vor Registrierung (wie bei Handwerkerportalen):
 * Gast wählt Leistung, beantwortet Fragen, beschreibt, lädt Fotos hoch, wählt Termin und Ort – erst dann Konto oder Anmeldung.
 */
test.describe.configure({ mode: "serial" });

const savedGuest = (page: Page) => async () => { await expect(page.getByText("Entwurf gespeichert")).toBeVisible(); };
const next = (page: Page) => page.getByRole("button", { name: "Weiter", exact: true }).click();
const png = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000", "hex");

async function fillAfterQuestions(page: Page, city = "Köln") {
  // Beschreibung + Foto
  await expect(page.getByRole("heading", { name: "Beschreiben Sie Ihren Auftrag" })).toBeVisible();
  await next(page);
  await expect(page.getByText(/mindestens 20 Zeichen/).last()).toBeVisible();
  await page.getByLabel("Beschreibung").fill("Bitte melden unter 0221 1234567 oder test@example.com");
  await expect(page.getByText(/keine E-Mail-Adressen oder Telefonnummern/).first()).toBeVisible();
  await page.getByLabel("Beschreibung").fill("Zwei neue Trennwände im Dachgeschoss, Zugang über Treppenhaus, kein Aufzug. Testdaten (E2E).");
  await page.getByLabel("Fotos oder Pläne hochladen").setInputFiles({ name: "zustand.png", mimeType: "image/png", buffer: png });
  await expect(page.getByText("zustand.png")).toBeVisible();
  // Gefälschte PDF wird abgelehnt
  await page.getByLabel("Fotos oder Pläne hochladen").setInputFiles({ name: "plan.pdf", mimeType: "application/pdf", buffer: Buffer.from("<html><script>alert(1)</script>") });
  await expect(page.locator('p[role="alert"]').filter({ hasText: /passt nicht zur Dateiendung|nicht erlaubt|nicht unterstützt/ })).toBeVisible();
  await savedGuest(page)();
  await next(page);
  // Termin
  await expect(page.getByRole("heading", { name: /Wann soll/ })).toBeVisible();
  await page.getByRole("button", { name: /^So schnell wie möglich/ }).click();
  await next(page);
  // Ort
  await expect(page.getByRole("heading", { name: /Wo soll/ })).toBeVisible();
  if ((await page.getByLabel("PLZ").inputValue()) === "") await page.getByLabel("PLZ").fill("50667");
  await page.getByRole("textbox", { name: /^Ort/ }).fill(city);
  await page.getByLabel("Art der Immobilie").selectOption("einfamilienhaus");
  await savedGuest(page)();
  await next(page);
  await expect(page.getByRole("heading", { name: /prüfen und abschicken/ })).toBeVisible();
}

test("Gast erstellt Auftrag über Gewerke-Seite und registriert sich erst am Ende", async ({ page }) => {
  await page.context().clearCookies();
  await page.goto("/leistungen/trockenbau");
  // Keine Postleitzahl am Anfang: der Ort wird erst im Schritt „Ort“ abgefragt
  await expect(page.getByPlaceholder("Ihre PLZ")).toHaveCount(0);
  await page.getByRole("button", { name: "Jetzt Auftrag beschreiben" }).click();
  await page.waitForURL(/\/auftrag-erstellen$/);
  // Leistung ist vorausgewählt, Start direkt bei den Detailfragen
  await expect(page.getByRole("heading", { name: "Details: Trockenbau" })).toBeVisible();
  // Pflichtfragen werden geprüft
  await next(page);
  await expect(page.locator('p[role="alert"]')).toContainText("Trockenbau");
  await answerVisibleQuestions(page, savedGuest(page));
  await next(page);
  await fillAfterQuestions(page);
  await expect(page.getByText("50667 Köln")).toBeVisible();

  // Entwurf überlebt einen Reload (Cookie + DB)
  await page.reload();
  await expect(page.getByRole("heading", { name: /prüfen und abschicken/ })).toBeVisible();

  // Konto anlegen (privat) und Auftrag direkt einstellen
  const email = `gast-${Date.now()}@e2e.demo.bau`;
  await page.getByLabel("Vor- und Nachname").fill("Gabi Gast");
  await page.getByLabel("E-Mail").fill(email);
  await page.getByLabel("Passwort").fill("gast-passwort-123");
  await page.getByText("Ich habe die Datenschutzhinweise gelesen").click();
  await page.getByRole("button", { name: "Konto anlegen und Auftrag einstellen" }).click();
  await page.waitForURL(/\/app\/ausschreibungen\/[0-9a-f-]{36}\?eingestellt=1/);
  await expect(page.getByText("Ihr Auftrag ist eingestellt")).toBeVisible();
  await expect(page.getByText(/Trockenbau/).first()).toBeVisible();
  await expect(page.getByText("zustand.png").first()).toBeVisible();

  // Gastentwurf ist verbraucht: neuer Aufruf startet leer bzw. leitet in den Konto-Assistenten
  await page.goto("/auftrag-erstellen");
  await page.waitForURL(/\/app\/neu/);
});

test("Gast meldet sich am Ende mit bestehendem Konto an; Handwerker-Zugang wird abgelehnt", async ({ page }) => {
  await page.context().clearCookies();
  await page.goto("/auftrag-erstellen");
  await expect(page.getByRole("heading", { name: "Welche Leistung brauchen Sie?" })).toBeVisible();
  // Ohne Leistung geht es nicht weiter
  await next(page);
  await expect(page.locator('p[role="alert"]')).toContainText("mindestens eine Leistung");
  // Suche
  await page.getByLabel("Leistung suchen").fill("Trockenbau");
  await page.getByRole("button", { name: /^Trockenbau$/ }).first().click();
  await expect(page.getByRole("button", { name: "Trockenbau entfernen" })).toBeVisible();
  await next(page);
  await expect(page.getByRole("heading", { name: "Details: Trockenbau" })).toBeVisible();
  await answerVisibleQuestions(page, savedGuest(page));
  await next(page);
  await fillAfterQuestions(page, "Düsseldorf");

  await page.getByRole("tab", { name: /Anmelden/ }).click();
  // Handwerksbetrieb darf keine Aufträge einstellen
  await page.getByLabel("E-Mail").fill(USERS.schneider);
  await page.getByLabel("Passwort").fill(PW);
  await page.getByRole("button", { name: "Anmelden und Auftrag einstellen" }).click();
  await expect(page.locator('p[role="alert"]')).toContainText("Handwerksbetrieb");
  // Auftraggeber: Entwurf wird übernommen, aber nur als Entwurf gespeichert (Haken entfernt)
  await page.getByText("Auftrag direkt einstellen.").click();
  await page.getByLabel("E-Mail").fill(USERS.client);
  await page.getByLabel("Passwort").fill(PW);
  await page.getByRole("button", { name: "Anmelden und Entwurf übernehmen" }).click();
  await page.waitForURL(/\/app\/neu\/[0-9a-f-]{36}\?schritt=review&uebernommen=1/);
  await expect(page.getByText("Ihr Auftrag wurde in Ihr Konto übernommen")).toBeVisible();
});

test("Gastentwurf ist ohne Cookie nicht erreichbar", async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto("/auftrag-erstellen");
  await expect(page.getByRole("heading", { name: "Welche Leistung brauchen Sie?" })).toBeVisible();
  await expect(page.getByRole("button", { name: /entfernen$/ })).toHaveCount(0);
  await ctx.close();
});

test("Ergebnis aus eigenem ChatGPT/Claude einfügen und Direktanfrage aus dem Betriebsprofil", async ({ page }) => {
  await page.context().clearCookies();
  // Direktanfrage: Profil → Assistent mit Hinweis
  await page.goto("/unternehmen/trockenbau-schneider");
  await page.getByRole("link", { name: "Diesen Betrieb direkt anfragen" }).click();
  await expect(page.getByText(/^Direktanfrage an /)).toBeVisible();
  // Eigenes KI-Ergebnis einfügen
  await page.getByRole("tab", { name: /Mit KI beschreiben/ }).click();
  await page.getByRole("button", { name: /eigenen ChatGPT oder Claude/ }).click();
  await page.getByLabel("Ergebnis des KI-Assistenten").fill('BAUPLATTFORM-AUFTRAG\n{"leistungen":["trockenbau"],"plz":"50667","ort":"Köln","objekt":"einfamilienhaus","beginn":"1-3m","titel":"Trennwände im DG (E2E)","beschreibung":"Zwei Trennwände im Dachgeschoss, Testdaten (E2E)."}');
  await page.getByRole("button", { name: "Übernehmen und prüfen" }).click();
  await expect(page.getByRole("heading", { name: "Details: Trockenbau" })).toBeVisible();
  await expect(page.getByText(/^Direktanfrage an /)).toBeVisible();
  // Ungültiges Ergebnis wird abgelehnt
  await page.context().clearCookies();
  await page.goto("/auftrag-erstellen");
  await page.getByRole("tab", { name: /Mit KI beschreiben/ }).click();
  await page.getByRole("button", { name: /eigenen ChatGPT oder Claude/ }).click();
  await page.getByLabel("Ergebnis des KI-Assistenten").fill('{"leistungen":["gibt-es-nicht"]}');
  await page.getByRole("button", { name: "Übernehmen und prüfen" }).click();
  await expect(page.locator('p[role="alert"]').filter({ hasText: "konnte nicht gelesen werden" })).toBeVisible();
});

test("Leistungen bündeln: Paket wählen, Bereich ergänzen, als Paket an einen Anbieter vergeben", async ({ page }) => {
  await page.context().clearCookies();
  await page.goto("/auftrag-erstellen");
  // Paket „Planung Umbau / Sanierung“ wählt vier Planungsleistungen auf einmal
  await page.getByRole("button", { name: /^Planung Umbau \/ Sanierung/ }).click();
  await expect(page.getByText("4 Leistungen gewählt")).toBeVisible();
  for (const n of ["Architektur / Objektplanung", "Tragwerksplanung / Statik", "Brandschutzplanung", "Boden- und Schadstoffgutachten"]) {
    await expect(page.getByRole("button", { name: `${n} entfernen` })).toBeVisible();
  }
  // Ganzer Bereich „Rohbau & Tragwerk“ dazu, dann wieder abwählen
  await page.getByRole("button", { name: /^Rohbau & Tragwerk/ }).click();
  await page.getByText("Ganzen Bereich „Rohbau & Tragwerk“ wählen").click();
  await expect(page.getByRole("button", { name: "Rohbau entfernen" })).toBeVisible();
  await page.getByText("Ganzen Bereich „Rohbau & Tragwerk“ wählen").click();
  await expect(page.getByRole("button", { name: "Rohbau entfernen" })).toHaveCount(0);
  await expect(page.getByText("4 Leistungen gewählt")).toBeVisible();
  // Einzelne Leistung per Kästchen abwählen
  await page.getByRole("button", { name: "Boden- und Schadstoffgutachten entfernen" }).click();
  await expect(page.getByText("3 Leistungen gewählt")).toBeVisible();
  // Vergabe als Paket
  await page.getByRole("button", { name: /^Als Paket an einen Anbieter/ }).click();
  await savedGuest(page)();
  await next(page);
  // Fragen je Leistung beantworten
  for (const n of ["Architektur / Objektplanung", "Tragwerksplanung / Statik", "Brandschutzplanung"]) {
    await page.getByRole("button", { name: new RegExp(`^${n.replace(/[/()]/g, "\\$&")} \\d+ %`) }).click();
    await expect(page.getByRole("heading", { name: `Details: ${n}` })).toBeVisible();
    await answerVisibleQuestions(page, savedGuest(page));
  }
  await next(page);
  await fillAfterQuestions(page, "Köln");
  await expect(page.getByText("Als Paket an einen Anbieter (eine Ausschreibung)")).toBeVisible();
  const email = `paket-${Date.now()}@e2e.demo.bau`;
  await page.getByLabel("Vor- und Nachname").fill("Paula Paket");
  await page.getByLabel("E-Mail").fill(email);
  await page.getByLabel("Passwort").fill("paket-passwort-123");
  await page.getByText("Ich habe die Datenschutzhinweise gelesen").click();
  await page.getByRole("button", { name: "Konto anlegen und Auftrag einstellen" }).click();
  await page.waitForURL(/\/app\/ausschreibungen\/[0-9a-f-]{36}\?eingestellt=1/);
  await expect(page.getByRole("heading", { name: /^Paket: Architektur \/ Objektplanung, Tragwerksplanung \/ Statik, Brandschutzplanung/ })).toBeVisible();
  // Genau eine Ausschreibung entstanden
  await page.goto("/app/ausschreibungen");
  await expect(page.getByText("1 Ausschreibungen")).toBeVisible();
});
