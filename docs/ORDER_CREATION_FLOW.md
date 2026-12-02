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

## Öffentliche Strecke ohne Anmeldung (`/auftrag-erstellen`)
Muster der großen Handwerkerportale: erst den Auftrag beschreiben, Zugang erst ganz am Ende.
Code: `src/app/(public)/auftrag-erstellen/QuickOrder.tsx`, Actions in `src/app/actions/quickOrder.ts`.

- **Einstiege:** Leistungssuche mit Unterleistungen, „Häufig gesucht“-Kacheln, alle Leistungen nach Kategorie,
  freie Beschreibung (regelbasierte Stichwort-Erkennung, anonym keine KI), mehrere Gewerke/Projekt,
  `?gewerk=<key>` (Startseitensuche) und **Direktanfrage** `?betrieb=<slug>` aus dem Betriebsprofil.
- **Eine Frage pro Bildschirm** mit Fortschritt in Prozent: PLZ/Ort, Immobilie, Art des Vorhabens, der Fragenkatalog
  des Gewerks aus der DB (Bedingungen, „Noch nicht bekannt“, „Wert ist geschätzt“), weitere Arbeiten derselben Kategorie,
  Beginn, Budget (nicht öffentlich), Fotos/Pläne, Titel/Beschreibung, privat/gewerblich, Prüfen, Konto.
- **Speicherung:** bis zum Absenden nur im Browser (`localStorage`), fortsetzbar auf demselben Gerät. Dateien werden erst beim Absenden hochgeladen.
- **Absenden:** registrieren oder mit bestehendem Zugang anmelden → regulärer Entwurf, Uploads, LV aus Regeln.
  Sind alle Pflichtangaben vollständig (inkl. bestätigter Standardbedingungen), wird sofort veröffentlicht;
  sonst geht es im Wizard beim Schritt „Prüfen“ mit den offenen Punkten weiter.
- Angemeldete Auftraggeber werden wie bisher in den vollständigen Wizard geleitet (außer bei Direktanfragen).
  LV-Import (`?modus=professional`) erfordert weiterhin einen Zugang.
- **Vergleich weiterer Portale** (Check24 Profis, Aroundhome, Blauarbeit, Houzz, Thumbtack, Angi, Checkatrade, Bark): übernommen
  wurden *passende Betriebe vor dem Konto-Schritt* (echtes Matching, Seitenleiste und Auswahl im Prüfschritt),
  *Begrenzung der Empfänger* (Standard: nur ausgewählte Betriebe, Vorauswahl der besten 3, höchstens 5; alternativ öffentlich)
  und eine *Vorschau des Leistungsverzeichnisses* aus den Antworten. Bewusst nicht übernommen: Preisschätzungen
  (keine belastbaren Richtpreise im System), Festpreis-Buchung und Online-Zahlung (Regel: nichts wird real bezahlt),
  Telefon-/E-Mail-Verifizierung per Code (kein realer Versand).
- **Mit KI beschreiben:** Freitext → Leistungsvorschlag und Vorbelegung der Fragen (`prefillAnswers` in `src/modules/ai/provider.ts`).
  Nur bekannte Frageschlüssel/Optionen, Zahlen im erlaubten Bereich; vorbelegte Antworten tragen `ai_suggested` und werden erst mit
  „Weiter“ auf der jeweiligen Frage zu `confirmed`. Ohne `ANTHROPIC_API_KEY` regelbasierter, gekennzeichneter Testmodus.
  Anonyme KI-Aufrufe sind per IP begrenzt (10/min, 60/Tag) und werden mangels Organisation nicht in `ai_requests` protokolliert.
- **Eigenes ChatGPT/Claude:** „Anleitung kopieren“ erzeugt einen Prompt mit allen Leistungsschlüsseln; der Assistent interviewt den Nutzer
  und gibt einen Block `BAUPLATTFORM-AUFTRAG {json}` aus, der hier eingefügt, gegen die Stammdaten geprüft und wie oben vorbelegt wird.
