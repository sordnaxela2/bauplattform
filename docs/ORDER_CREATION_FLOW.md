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
