# Auftragserstellung (Wizard)

Route: `/app/neu` → `/app/neu/[draftId]`. Code: `src/app/app/neu/[draftId]/Wizard.tsx`, Actions in
`src/app/actions/wizard.ts`, Fachlogik in `src/modules/questionnaire` und `src/modules/tenders`.

## Grundprinzipien
- **Entwurf zuerst.** Jeder Start legt einen `tender_drafts`-Datensatz an. Jede Eingabe wird nach 700 ms automatisch
  gespeichert (Statusanzeige „Speichert…“ / „Gespeichert“). Entwürfe sind fortsetzbar, duplizierbar und archivierbar.
- **Whitelist beim Speichern.** `saveDraftAction` übernimmt nur bekannte Felder; Antworten werden gegen den Fragenkatalog geprüft.
- **Herkunft jedes Werts** (`value_source`): `confirmed`, `estimated`, `extracted`, `ai_suggested`, `unknown`.
- **Kein Veröffentlichen ohne Vollständigkeit.** `draftCompleteness` nennt fehlende Pflichtfragen mit Namen und Grund.

## Schritte
| # | Schritt | Inhalt |
|---|---|---|
| 1 | KI | Freitext; KI (oder gekennzeichnete Testimplementierung) schlägt Gewerke vor. Nur Vorschlag. |
| 2 | Art | Einzelnes Gewerk oder mehrere Gewerke (je Gewerk eine Ausschreibung; gebündelte GU-Vergabe noch nicht verfügbar) |
| 3 | Projekt | Bestehendes Projekt oder neues (Name, Adresse, PLZ) |
| 4 | Gewerke | Suche über 49 Gewerke in 7 Kategorien |
| 5 | Fragen | Dynamischer Katalog je Gewerk mit Bedingungen, Einheiten, Min/Max |
| 6 | Details | Titel, Beschreibung, Besonderheiten, Zugang |
| 7 | Dokumente | Upload mit Typprüfung (Magic Bytes), max. 20 MB, Kategorien |
| 8 | LV | Erzeugen aus Regeln, dann im LV-Editor bearbeiten |
| 9 | Bedingungen | Vertragsart, Angebotsfrist, Ausführung, Einbehalt, Zahlungsziel |
| 10 | Veröffentlichung | Öffentlich, eingeladen, Netzwerk; Einladungen |
| 11 | Prüfung | Zusammenfassung, Vollständigkeit, Veröffentlichen |

## LV-Erzeugung
`boq_generation_rules` je Gewerk: Abschnitt, Kurz-/Langtext, Einheit, **Mengenformel** über Antwortschlüssel
(z. B. `wall_length * room_height`), Bedingungen (ODER-Gruppen aus UND-Bedingungen) und Textbausteine je Antwort.
Formeln werden sicher ausgewertet (eigener Parser, kein `eval`), Ergebnisse als `numeric`-String gespeichert.
Positionen aus Regeln tragen `quantitySource = "estimated"`, importierte `extracted`, manuelle `confirmed`.

## Veröffentlichen
`publishDraftAction` erzeugt in einer Transaktion: Projekt (falls neu), Ausschreibung mit fortlaufender Nummer
(`number_sequences`), Pakete, LV-Bezug, Dokumente, Einladungen und Audit-Eintrag. Der Entwurf wird `converted`.

## Auftrag vor Registrierung (Gäste)
Route `/auftrag-erstellen` (Code: `src/app/(public)/auftrag-erstellen`, `src/modules/guest/service.ts`). Wie bei
Handwerkerportalen üblich (MyHammer, Check24 Profis, Bark, Thumbtack) kommt die Anmeldung erst ganz am Ende.

1. **Leistung**: Suche, Kategorien oder „Mit KI beschreiben“ (Freitext → Leistungen, Antworten, Termin, Ort als KI-Vorschlag)
2. **Details**: Fragenkatalog aus der DB; KI-Vorschläge müssen bestätigt werden
3. **Beschreibung**: Titel, Text (Kontaktdaten werden blockiert), bis zu 6 Fotos/PDF (Magic-Byte-Prüfung, 10 MB)
4. **Termin**, 5. **Ort** (PLZ, Ort, optional Straße, Immobilien- und Vorhabenart)
6. **Abschicken**: Zusammenfassung, dann Konto anlegen (privat/gewerblich) oder anmelden. Optional direkt einstellen
   (Standardbedingungen, 14 Tage Angebotsfrist) oder nur als Entwurf ins Konto übernehmen.

Einstiege: Startseiten-Suche und „Beliebte Leistungen“, `/leistungen` und `/leistungen/[gewerk]` (mit PLZ-Feld),
Kopfzeile, Einmal-Links aus Claude/ChatGPT (`/auftrag-erstellen/fortsetzen/[code]`, siehe [AI_ASSISTANTS.md](AI_ASSISTANTS.md)).
Der Gastentwurf liegt in `guest_drafts`, erreichbar nur über ein zufälliges Cookie-Token (Hash in der DB), 30 Tage gültig.
## Zusammenführung mit der Mac-Version
Die Mac-Version hatte eine zweite öffentliche Strecke (eine Frage pro Bildschirm, nur im Browser gespeichert).
Übernommen wurde eine Strecke, der serverseitig gespeicherte Gastentwurf (oben), weil MCP-Übergabelinks, Gewerke-Seiten
und Tests darauf aufbauen. Aus der Mac-Version übernommen:
- **„Lieber mit Ihrem eigenen ChatGPT oder Claude?“** im Reiter „Mit KI beschreiben“: Anleitung kopieren, im eigenen
  Assistenten beantworten, Ergebnisblock `BAUPLATTFORM-AUFTRAG {…}` einfügen. Der Block wird serverseitig gelesen
  (`parseOwnAiResult`), nur bekannte Leistungen und Werte, Kontaktdaten entfernt, Antworten bereinigt und als KI-Vorschlag markiert.
- **Direktanfrage** `?betrieb=<slug>` aus dem Betriebsprofil: der Entwurf lädt beim Abschicken nur diesen Betrieb ein.
- **Profi-Modus** `?modus=professional` (LV-Import) führt zur Registrierung bzw. in den Konto-Assistenten.

## Leistungen bündeln und Planungsleistungen
Siehe [PACKAGES_RESEARCH.md](PACKAGES_RESEARCH.md). Schritt 1 bietet Pakete, ganze Bereiche und Einzelauswahl (bis 12 Leistungen).
Ab zwei Leistungen wählt der Nutzer „Einzeln je Leistung“ (je Leistung eine Ausschreibung) oder „Als Paket an einen Anbieter“
(eine Ausschreibung, gemeinsames LV). Die Postleitzahl wird erst im Schritt „Ort“ abgefragt.
