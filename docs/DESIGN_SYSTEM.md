# Design System

Schlicht, ruhig, modern: viel Weißraum, eine Akzentfarbe, neutrale Grautöne, weiche Schatten statt harter Linien.
Orientiert an gängigen Prinzipien moderner B2B-Software und Handwerkerportale (klare Hierarchie, eine Frage pro Bildschirm,
große Sucheinstiege), ohne Marken, Texte, Bilder oder konkrete Oberflächen anderer Anbieter zu übernehmen.
Tailwind v4 mit Tokens in `src/app/globals.css`, Bausteine in `src/components/ui`, Statusanzeigen in `src/components/status.tsx`.
Schrift: Inter (variabel, lokal eingebunden über `@fontsource-variable/inter`, keine externen Font-Server).

## Tokens
| Token | Wert | Verwendung |
|---|---|---|
| `--color-bg` | #fafafa | Seitenhintergrund |
| `--color-surface` | #ffffff | Karten, Tabellen, Kopfzeilen |
| `--color-subtle` | #f4f4f5 | Hover, aktive Navigation, Segment-Tabs |
| `--color-border` / `-strong` | #e8e8eb / #d4d4d8 | Linien / Hover-Rahmen |
| `--color-ink` / `-2` / `-3` | #111113 / #52525b / #8a8a93 | Text primär/sekundär/Hinweis |
| `--color-brand` / `-ink` / `-soft` | #2453e0 / #1b40b3 / #eef2fd | Primäraktion, Fokus, Auswahl (sparsam) |
| `--color-ok` / `warn` / `bad` / `info` (+ `-soft`) | grün / bernstein / rot / petrol | Status, immer mit Text |
| Radius `sm` / `md` / `lg` / `xl` | 8 / 10 / 14 / 20 px | Navigation / Buttons, Eingaben / Karten / Hero-Flächen |
| `shadow-xs` / `shadow-card` / `shadow-pop` | sehr weich | Buttons, Eingaben / Karten, Tabellen / Dropdowns |

## Muster
- **Seitentitel** 22 px, halbfett, leicht verringerte Laufweite; Untertitel in `ink-2`.
- **Navigation (App)**: helle Seitenleiste, aktive Einträge grau hinterlegt statt farbig, Gruppen ohne Großbuchstaben.
- **Tabellen**: weiße Kopfzeile in `ink-3`, Titel-Links in Textfarbe (Akzent erst beim Hover), Nummern ohne Umbruch.
- **Filter**: runde Chips, aktiver Chip dunkel gefüllt.
- **Startseite**: zentrierter Hero mit einer Suche, Schnellwahl-Chips, eine Primär- und eine Sekundäraktion, Kennzahlenleiste,
  nummerierte Schrittkarten, dunkles Abschlussband.
- **Fokus**: sichtbarer 2-px-Ring in Akzentfarbe (`:focus-visible`), Eingaben mit weichem Fokus-Halo.

## Regeln
- **Zahlen** rechtsbündig, deutsches Format (`1.234,56 €`), Mengen mit Einheit, negative Werte rot.
- **Status** immer als Badge mit Text, nie nur Farbe.
- **Aktionen**: eine Primäraktion pro Bereich; zerstörende Aktionen mit Bestätigung; deaktivierte Aktionen mit Grund
  („noch nicht verfügbar“, „Frist abgelaufen“).
- **Rückmeldung**: Fehler am Feld, Erfolg als kurze Meldung, Autosave-Anzeige „Gespeichert“.
- **KI-Werte** tragen ein „KI-Vorschlag“-Badge, bis sie bestätigt sind. Demodaten tragen „Demo“.
- **Leere Zustände** erklären den nächsten Schritt mit Link.
- **Mobil**: Navigation als Menü, Tabellen in Karten umgebrochen oder horizontal scrollbar innerhalb ihres Containers,
  Touch-Ziele mindestens 40 px. Getestet ab 412 px (Pixel 7) ohne Seiten-Überlauf.
- **Diagramme** (recharts): Budget vs. Prognose je Kostengruppe, Cashflow kumuliert; Achsen in €, Tooltips mit Beträgen.

## Marke und Illustrationen

- **Name und Farben zentral:** `src/lib/brand.ts` (`ACTIVE`). Ein Markenwechsel ist eine Zeile; Name, Claim, Akzent- und Highlightfarbe
  gehen über CSS-Variablen auf `<html>` in alle Seiten, Exporte (Excel-Ersteller, Bankreport), OpenAPI und den MCP-Server.
- **Logo:** `src/components/BrandMark.tsx`, je Namensvorschlag ein eigenes SVG-Zeichen.
- **Illustrationen:** `src/components/illustrations.tsx`, eigene Inline-SVGs (keine Fremd- oder Stockbilder): Hero, vier Ablaufschritte,
  vier Zielgruppen, leerer Zustand (`EmptyState`). Farben über `--color-brand`, `--color-brand-soft`, `--color-highlight`.
- **Arbeitsbereich:** Navigation mit Symbolen (lucide), aktive Einträge in Markenfarbe, Organisationskürzel im Kontowechsler,
  Begrüßungskarte auf der Übersicht.
