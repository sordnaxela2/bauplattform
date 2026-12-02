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
| E-Rechnung erzeugen: XRechnung 3.0 (CII) je Rechnung, Pflichtfeldprüfung | ✅ (nicht gegen KoSIT-Validator geprüft) |
| E-Rechnung empfangen/einlesen, ZUGFeRD (PDF/A-3) | ⛔ |
| DATEV-Buchungsstapel (EXTF 700) Eingangs-/Ausgangsrechnungen, Personenkonten, KOST1/KOST2 | ✅ (Testimport beim Steuerberater nötig) |
| Rechnungsbuch (Excel), Exportprotokoll mit SHA-256 | ✅ |
| SEPA-Überweisungsdatei pain.001.001.09 für freigegebene Rechnungen | ✅ (Bankanbindung/EBICS ⛔) |
| Bauabzugsteuer § 48 EStG: Prüfung Freistellungsbescheinigung, Bagatellgrenze, 15 % Abzug in SEPA | ✅ (keine BZSt-Online-Abfrage) |
| Nachweise im Profil (§ 48b, USt 1 TG, Unbedenklichkeit) mit Ablaufdatum | ✅ |
| Bauträger-Vertrieb: Einheiten, Käufer, Kaufverträge, MaBV-Ratenplan (§ 3 Abs. 2), Voraussetzungen (§ 3 Abs. 1), § 650m-Einbehalt | ✅ |
| Käufer-Zahlungsaufforderungen (druckbares Schreiben), Zahlungseingänge, Überfälligkeit, Excel | ✅ |
| Sonderwünsche als eigener Vorgang, Abnahme Sonder-/Gemeinschaftseigentum | ⛔ |
| Mittelabrufe und Finanzierungen anlegen | 🟡 Tabellen und Anzeige vorhanden, Anlage ⛔ |
| Mitglieder einladen, Rollen ändern | ⛔ |
| Bewertungen | ⛔ |
| Bautagebuch, Aufmaßblätter, Chat | ⛔ |
| Belege in der Bankansicht | ⛔ |

## Bekannte Einschränkungen
- Rate-Limit im Arbeitsspeicher (nur Einzelinstanz).
- Dateien lokal unter `STORAGE_DIR`.
- KI ohne `ANTHROPIC_API_KEY` als gekennzeichnete Testimplementierung (Stichwortabgleich).
