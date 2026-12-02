# Umsetzungsstand

Stand: 02.12.2026. Legende: ✅ fertig und getestet · 🟡 teilweise · ⛔ in der Oberfläche als „noch nicht verfügbar“ gekennzeichnet

## Kernfluss Phase 1
| Schritt | Status | Wo |
|---|---|---|
| Projekt erstellen | ✅ | `/app/projekte`, im Wizard |
| Gewerk auswählen (49 Gewerke, KI-Vorschlag optional) | ✅ | Wizard Schritt 1 und 4 |
| Dynamischer Fragenkatalog aus der DB | ✅ (7 Gewerke tief, übrige generisch) | Wizard Schritt 5 |
| LV erstellen und bearbeiten | ✅ | Wizard Schritt 8, `/app/lv/[id]` |
| Ausschreibung veröffentlichen | ✅ | Wizard Schritt 11 |
| Handwerker einladen | ✅ (nur Postausgang, kein Versand) | `/app/ausschreibungen/[id]` |
| Angebot abgeben | ✅ | `/app/angebote/[tenderId]` |
| Angebote vergleichen | ✅ | `/app/ausschreibungen/[id]/preisspiegel` |
| Auftrag vergeben | ✅ (Vergabevermerk, §13b) | Preisspiegel |
| Nachtrag | ✅ | `/app/auftraege/[id]` |
| Abschlagsrechnung | ✅ (kumulativ, Menge oder %) | `/app/rechnungen/[id]` |
| Rechnung freigeben | ✅ (3 Stufen, Vier-Augen) | `/app/rechnungen/[id]` |
| Zahlung erfassen | ✅ (manuell) | `/app/rechnungen/[id]`, `/app/zahlungen` |
| Baukosten aktualisieren | ✅ | `/app/projekte/[id]` |
| Bankreport exportieren | ✅ (Excel, Bankansicht) | `/api/bankreport/[projectId]`, `/app/bank` |

## Weitere Funktionen
| Funktion | Status |
|---|---|
| Registrierung, Anmeldung, Organisationswechsel, Anmeldesperre | ✅ |
| Entwürfe mit Autosave, Duplizieren | ✅ |
| Dokument-Upload mit Magic-Byte-Prüfung, geschützter Download | ✅ |
| LV: Excel-Einfügen, Excel-Export (Bieter mit leeren Preisspalten) | ✅ |
| Passende Ausschreibungen, Merkliste, Einladungen, öffentliche Einladungsseite | ✅ |
| Benachrichtigungen | ✅ |
| Budget je Kostengruppe bearbeiten, Prognose, Cashflow, Diagramme | ✅ |
| Bankzugriff erteilen/entziehen | ✅ |
| Admin: Gewerke aktivieren, Fragetexte/Pflicht ändern, Postausgang, Audit-Protokoll | ✅ |
| Admin: neue Fragen/Bedingungen anlegen | ⛔ (Pflege über `src/db/catalog.ts`) |
| Gebündelte GU-Paketvergabe | ⛔ |
| KI-Auswertung von Plänen | ⛔ |
| GAEB DA XML | ⛔ |
| E-Rechnung XRechnung 3.0 (UBL) erzeugen, validiert mit KoSIT-Schematron | ✅ `/api/rechnungen/[id]/xrechnung` |
| E-Rechnung ZUGFeRD erzeugen, externe E-Rechnungen empfangen | ⛔ |
| DATEV-Buchungsstapel (EXTF 700) Eingang/Ausgang, Kostenstellen, Exportprotokoll | ✅ `/app/buchhaltung` (Format noch mit Kanzlei testen) |
| SEPA-Überweisungsdatei (pain.001.001.09) | ✅ `/app/zahlungen` |
| Bankanbindung (EBICS/FinTS), Zahlungsabgleich CAMT | ⛔ |
| Bauabzugsteuer: Freistellungsbescheinigung § 48b, Prüfung je Rechnung, SEPA-Sperre | ✅ (Einbehalt/Anmeldung ⛔) |
| Öffentliche API v1 (lesend): Projekte, Ausschreibungen, Angebote nach Zeitraum, Rechnungen, XRechnung; Schlüssel je Organisation | ✅ `/api/v1`, `/app/api-zugang`, siehe `API.md` |
| Webhooks, schreibende API | ⛔ |
| „Mit eigenem ChatGPT/Claude“: Anleitung kopieren, Ergebnis einfügen, serverseitig geprüft, als KI-Vorschlag markiert | ✅ |
| Direktanfrage an einen Betrieb aus dem Betriebsprofil (`?betrieb=`) | ✅ (nur Gäste; angemeldet über Einladung im Assistenten) |
| Mittelabrufe und Finanzierungen anlegen | 🟡 Tabellen und Anzeige vorhanden, Anlage ⛔ |
| Mitglieder einladen, Rollen ändern | ⛔ |
| Bewertungen | ⛔ |
| Bautagebuch, Aufmaßblätter, Chat | ⛔ |
| Belege in der Bankansicht | ⛔ |

## Bekannte Einschränkungen
- Rate-Limit im Arbeitsspeicher (nur Einzelinstanz).
- Dateien lokal unter `STORAGE_DIR`.
- KI ohne `ANTHROPIC_API_KEY` als gekennzeichnete Testimplementierung (Stichwortabgleich).

## Ergänzung 02.12.2026
| Funktion | Status |
|---|---|
| Auftrag ohne Anmeldung (6 Schritte, Login am Ende) | ✅ |
| Gewerke-Landingpages `/leistungen/[gewerk]` mit PLZ-Einstieg | ✅ |
| Auftrag mit KI beschreiben (Freitext → strukturierter Entwurf, bestätigungspflichtig) | ✅ |
| MCP-Server für Claude/ChatGPT (5 Werkzeuge, Einmal-Link, persönliche Schlüssel) | ✅ |
| OAuth-Anmeldung aus Claude.ai/ChatGPT | ⛔ |
| E-Mail-Bestätigung neuer Gastkonten | ⛔ (kein E-Mail-Versand im Demobetrieb) |
| Automatische Bildauswertung | ⛔ |
