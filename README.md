# Bauplattform

B2B-Marktplatz und Finanz-Betriebssystem für Bauprojekte in Deutschland: ausschreiben wie bei einem Handwerkerportal,
vergeben und abrechnen wie in professioneller Vergabe- und Controllingsoftware, mit Bankreport für die Finanzierung.

**Auftrag ohne Anmeldung:** Besucher beschreiben ihren Auftrag (auch per KI oder über ihren eigenen Claude/ChatGPT) und registrieren sich erst zum Abschicken.

**Phase 1 ist durchgängig umgesetzt:** Projekt → Gewerk → dynamischer Fragenkatalog → LV → Ausschreibung → Einladung →
Angebot → Preisspiegel → Vergabe → Nachtrag → Abschlagsrechnung → Freigabe (Vier-Augen) → Zahlung → Baukosten → Bankreport.

> Sicherheitsregel: Es wird nichts real versendet oder bezahlt. E-Mails landen im Postausgang mit Status
> „nicht versendet (Demo)“, Zahlungen werden nur manuell erfasst. Alle Daten sind Demodaten.

## Schnellstart
Voraussetzungen: Node 22+, PostgreSQL 16.

```bash
cp .env.example .env            # DATABASE_URL und SESSION_SECRET anpassen
npm install
npm run db:reset                # Schema anlegen und Demodaten laden
npm run dev                     # http://localhost:3000
```

Produktionsbuild: `npm run build && npm start`.

## Demo-Zugänge (Passwort jeweils `demo1234`)
| E-Mail | Rolle |
|---|---|
| anna.bauer@demo.bau | Auftraggeber „Rheinwerk“, Inhaberin (alle Rechte) |
| markus.klein@demo.bau | Rheinwerk, Bauleitung (technische Prüfung, Nachträge stellen) |
| sabine.wolf@demo.bau | Rheinwerk, Kaufmännisch (kaufmännische Prüfung, Zahlungsfreigabe) |
| jonas.berg@demo.bau | zweiter Auftraggeber (Bestand) |
| info@schneider.demo.bau | Handwerker Trockenbau |
| kontakt@kaya.demo.bau | Handwerker |
| kalkulation@meyer.demo.bau, hoffmann@maler.demo.bau, lux@elektro.demo.bau u. a. | weitere Handwerksbetriebe |
| kredit@musterbank.demo.bau | Bank (nur freigegebene Projekte) |
| admin@demo.bau | Plattform-Admin |

## Tests
```bash
npm run typecheck
npm test                        # Unit-Tests (Vitest): Geld, Rechnungen, Fragenkatalog, Preisspiegel, Prognose
npm run e2e                     # Playwright: kompletter Flow, 520 LV-Positionen, Rechte, Mobil
```
Aktueller Stand: 20/20 Unit-Tests und 11/11 E2E-Tests grün, Build ohne Warnungen. Details in
[docs/TEST_REPORT.md](docs/TEST_REPORT.md).

## Konfiguration
| Variable | Zweck |
|---|---|
| `DATABASE_URL` | PostgreSQL-Verbindung |
| `SESSION_SECRET` | mindestens 32 Zeichen, in Produktion zufällig |
| `ANTHROPIC_API_KEY`, `AI_MODEL` | optional; ohne Schlüssel läuft eine gekennzeichnete Testimplementierung |
| `STORAGE_DIR` | Ablage für Uploads (Standard `./storage`) |
| `PUBLIC_BASE_URL` | optional; öffentliche Adresse für Links aus dem MCP-Server |

## Dokumentation
- [Wettbewerbsanalyse](docs/COMPETITOR_RESEARCH.md) · [Produktanforderungen](docs/PRODUCT_REQUIREMENTS.md) ·
  [User Journeys](docs/USER_JOURNEYS.md) · [Auftragserstellung](docs/ORDER_CREATION_FLOW.md) ·
  [Fragenkataloge](docs/TRADE_QUESTIONNAIRES.md)
- [Datenbankschema](docs/DATABASE_SCHEMA.md) · [Architektur](docs/ARCHITECTURE.md) · [Design System](docs/DESIGN_SYSTEM.md) ·
  [Sicherheit](docs/SECURITY.md)
- [Umsetzungsstand](docs/IMPLEMENTATION_STATUS.md) · [Roadmap](docs/ROADMAP.md) · [Testbericht](docs/TEST_REPORT.md)
- [Claude/ChatGPT verbinden (MCP)](docs/AI_ASSISTANTS.md)
- Arbeitsregeln für Entwickler und KI-Assistenten: [CLAUDE.md](CLAUDE.md)
