# Gewerke-Fragenkataloge

Kataloge liegen in der Datenbank und werden aus `src/db/catalog.ts` geseedet. Admins können Fragetexte und Pflichtangaben
unter `/app/admin/gewerke` ändern.

## Tabellen
- `trade_categories`, `trades` – 49 Gewerke in 7 Kategorien
- `question_templates` – Schlüssel, Frage, Hilfetext, Typ (`single_choice`, `multi_choice`, `number`, `text`, `textarea`,
  `boolean`, `date`), Einheit, Min/Max, Pflicht, Reihenfolge
- `question_options` – Antwortoptionen
- `conditional_rules` – Frage wird nur gezeigt, wenn Bedingungen erfüllt sind (`eq`, `neq`, `includes`, `gt`, `gte`, `lt`, `lte`)
- `boq_generation_rules` – erzeugt LV-Positionen aus Antworten

## Abdeckung
| Gewerk | Fragen | LV-Regeln |
|---|---|---|
| Trockenbau | 19 | 10 |
| Rohbau / Mauerwerk | 15 | 6 |
| Maler | 10 | 6 |
| Elektro | 8 | 7 |
| Fliesen | 7 | 4 |
| Bodenbelag | 7 | 4 |
| Sanitär | 3 | 3 |
| Generischer Katalog (alle übrigen Gewerke) | 5 | 1 |

## Referenz: Trockenbau
| Schlüssel | Frage | Typ | Pflicht |
|---|---|---|---|
| services | Welche Leistungen werden benötigt? | Mehrfachauswahl | ja |
| wall_length | Wie lang sind die neuen Wände insgesamt? | Zahl (m) | ja |
| room_height | Welche Raumhöhe liegt vor? | Zahl (m, max. 20) | ja |
| wall_system | Welche Wandkonstruktion? | Auswahl | |
| door_openings | Wie viele Türöffnungen? | Zahl | |
| insulation | Dämmung (Mineralwolle)? | Auswahl | |
| ceiling_area | Wie groß ist die Deckenfläche? | Zahl (m²) | ja* |
| ceiling_type | Welche Deckenart? | Auswahl | |
| ceiling_hang | Abhängehöhe der Decke | Zahl | |
| lining_length | Länge der Vorsatzschalen | Zahl | |
| fireboard_desc | Was soll brandschutztechnisch verkleidet werden? | Text | |
| board_type | Welche Beplankung? | Auswahl | |
| fire_protection | Brandschutzanforderungen? | Auswahl | |
| sound_protection | Schallschutzanforderungen? | Auswahl | |
| surface_quality | Oberflächenqualität (Q1–Q4) | Auswahl | |
| humid_rooms | Feuchträume betroffen? | Auswahl | |
| material_by | Wer stellt das Material? | Auswahl | |
| plans_available | Sind Pläne vorhanden? | Auswahl | |
| floor_access | Geschoss und Aufzug | Auswahl | |

\* Pflicht nur, wenn die Frage durch eine Bedingung sichtbar ist (z. B. `services` enthält `ceilings`). Ausgeblendete
Fragen werden nie als fehlend gewertet.

Beispielregel: Position „Nichttragende Montagewand herstellen“, Einheit m², Menge `wall_length * room_height`,
nur wenn `services` `walls` enthält; Langtext ergänzt je nach `board_type` („Beplankung: GKB.“ usw.).

## Neuen Katalog anlegen
1. Gewerk und Fragen in `src/db/catalog.ts` ergänzen (oder per Admin-Oberfläche Texte anpassen).
2. Bedingungen und LV-Regeln ergänzen, `npm run db:reset`.
3. Unit-Test in `tests/unit/questionnaire.test.ts` für Sichtbarkeit und Formeln ergänzen.
