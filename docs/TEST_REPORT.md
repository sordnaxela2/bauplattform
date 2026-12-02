# Testbericht

Stand: 02.12.2026, lokale Umgebung (Node 22, PostgreSQL 16, Chromium über Playwright 1.65), frische Demodaten (`npm run db:reset`).

## Zusammenfassung
| Prüfung | Ergebnis |
|---|---|
| `npm run typecheck` | ✅ keine Fehler |
| `npm run build` | ✅ ohne Warnungen |
| Unit-Tests (`npm test`) | ✅ 20 von 20 |
| E2E-Tests (`npm run e2e`) | ✅ 11 von 11 |
| Rundgang über alle Seiten und Rollen (Smoke-Crawl) | ✅ 0 Fehlerseiten |

## Unit-Tests (Vitest, `tests/unit`)
- **Geld** (4): keine Gleitkommafehler, kaufmännisches Runden, deutsche Eingaben parsen, Euro formatieren.
- **Rechnung** (4): 1. Abschlag mit Einbehalt und USt; 2. Abschlag zieht bereits Abgerechnetes ab (keine Doppelabrechnung);
  Nachlass und §13b; Warnung bei Mehrmengen und Mengenkorrekturen.
- **Fragenkatalog und LV** (8): sichere Formelauswertung, Ablehnung von Code in Formeln, Folgefragen, Pflichtfelder mit
  „Noch nicht bekannt“, Entfernen ausgeblendeter Antworten, LV-Erzeugung mit Textbausteinen, unbekannte Mengen werden
  markiert statt geraten.
- **Preisspiegel, Prognose, Matching, Rollen** (4): Ausreißer und fehlende Positionen, Prognose ohne Doppelzählung,
  nachvollziehbares Matching, Trennung von Prüfung und Zahlungsfreigabe.

## E2E-Tests (Playwright, `tests/e2e`)
| Test | Projekt | Deckt ab |
|---|---|---|
| Auftraggeber erstellt und veröffentlicht eine Trockenbau-Ausschreibung | Desktop | Wizard alle Schritte, Autosave, Pflichtfragen, Upload einer gefälschten PDF wird abgelehnt, LV-Erzeugung, Veröffentlichung, Einladung (nur Postausgang) |
| Zwei Handwerksbetriebe geben Angebote ab | Desktop | Angebotseditor, Summen, Abgabe |
| Preisspiegel und Vergabe mit Vergabevermerk | Desktop | Vergleich, Vergabe, Absagen |
| Auftragnehmer stellt Nachtrag und Abschlagsrechnung | Desktop | Nachtrag, Rechnungsentwurf, Einreichen |
| Auftraggeber genehmigt Nachtrag, prüft Rechnung, gibt frei | Desktop | 3 Prüfstufen, **Vier-Augen-Sperre**, Zahlungserfassung |
| Baukosten aktualisiert und Bankreport exportierbar | Desktop | Controlling-Werte, Excel-Download, Bankansicht |
| LV mit über 500 Positionen bleibt bedienbar | Desktop | Import von **520 Positionen**, Bearbeiten, Suche; Import + Neuaufbau ca. **0,6 s** |
| Mandantentrennung und Rollenrechte | Desktop | Anonym → Login bzw. 401; Handwerker sieht fremde Ausschreibung, Projekt, Auftrag, Rechnung, Bankreport, Admin nur als 404; Bank ohne Freigabe → 404; Bauleitung kann weder vergeben noch ausschreiben |
| Login-Sperre greift nur bei Fehlversuchen | Desktop | 10 Fehlversuche sperren, erfolgreiche Anmeldungen zählen nicht |
| Mobile: öffentliche Seiten und Auftragserstellung | Pixel 7 | kein horizontaler Überlauf, Wizard bedienbar |
| Mobile: Handwerker findet Auftrag | Pixel 7 | passende Aufträge, Angebotsseite |

## Während der Tests gefundene und behobene Fehler
- Server-Komponenten übergaben Funktionen als `redirectTo` an Client-Komponenten (Fehler 500) → String-Vorlage mit `{data}`.
- Doppelte Ausschreibungsnummer beim Veröffentlichen, weil der Seed Nummernkreise nicht nachgeführt hat → Seed synchronisiert `number_sequences`.
- Anmeldesperre zählte auch erfolgreiche Anmeldungen → nur Fehlversuche zählen.
- Vollständigkeitshinweis nannte fehlende Pflichtfragen nicht → Hinweis nennt jetzt Frage und Grund.

## Nicht getestet
Echter E-Mail-Versand und echte Zahlungen (bewusst nicht vorhanden), Lasttests mit vielen parallelen Nutzern,
andere Browser als Chromium, Barrierefreiheit mit Screenreader.

## Ausführen
```bash
npm run db:reset
npm run build && npm start   # oder E2E_BASE_URL=http://localhost:3000 setzen, wenn bereits ein Server läuft
npm test
npm run e2e
```

## Nachtrag 02.12.2026: Auftrag ohne Anmeldung, KI-Entwurf, MCP-Server
Frische Demodaten, `next build` ohne Fehler. **Unit 25/25, E2E 17/17 grün.**
- `tests/unit/ai-draft.test.ts` (5): Bereinigung von KI-Antworten (nur bekannte Fragen/Optionen, Min/Max, „unbekannt“ nur wo erlaubt), regelbasierte Extraktion, Entfernen von Kontaktdaten.
- `tests/e2e/guest.spec.ts` (3): Gast über Gewerke-Seite mit PLZ → Pflichtfragen, Kontaktdaten-Sperre, Foto-Upload, gefälschte PDF abgelehnt, Reload behält Entwurf, Registrierung → Auftrag eingestellt mit Foto; Gast → Handwerker-Login abgelehnt → Auftraggeber-Login übernimmt Entwurf; ohne Cookie kein Zugriff.
- `tests/e2e/mcp.spec.ts` (3): Protokoll (initialize, Notification 202, GET 405), Werkzeuge ohne/mit Schlüssel, ungültige Antworten verworfen, Einmal-Link nur einmal nutzbar, KI-Werte müssen bestätigt werden, Telefonnummer entfernt, Schlüssel erstellen → Ausschreibungen/Angebote lesen → Entwurf im Konto → Widerruf sperrt sofort (401).

## Zusammenführung und Design-Pass (02.12.2026)
Branch `integration/zusammenfuehrung`: Hauptstand + API/Exporte (PR 1) + Auftrag ohne Anmeldung, KI-Beschreibung, MCP-Server + neues Design.
- Nach frischem `npm run db:reset`: Typecheck sauber, Build sauber, Unit 43/43, E2E 22/22; nach Einarbeitung der Mac-Version: Unit 46/46, E2E 23/23 (Desktop und Mobil, ohne horizontalen Überlauf).
- Hinweis: `tests/e2e/exports.spec.ts` legt feste Testdaten an (z. B. Freistellungsbescheinigung „E2E-4711“) und ist nur nach
  einem Datenbank-Reset wiederholbar.

## Pakete, Planungsleistungen, PLZ später (02.12.2026)
Nach `npm run db:reset`: Typecheck und Build sauber, Unit 46/46, E2E 24/24 (neu: Paket wählen, Bereich wählen/abwählen,
Paketvergabe erzeugt genau eine Ausschreibung „Paket: …“; Leistungsseite ohne PLZ-Feld).
