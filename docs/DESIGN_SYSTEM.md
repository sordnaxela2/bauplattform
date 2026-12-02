# Design System

Ruhig, dicht, professionell: eher Controlling-Software als Werbeseite. Tailwind v4 mit Tokens in `src/app/globals.css`,
Bausteine in `src/components/ui`, Statusanzeigen in `src/components/status.tsx`.

## Tokens
| Token | Wert | Verwendung |
|---|---|---|
| `--color-bg` | #f7f7f5 | Seitenhintergrund |
| `--color-surface` | #ffffff | Karten, Tabellen |
| `--color-subtle` | #f1f1ee | Tabellenköpfe, Hover |
| `--color-border` / `-strong` | #e4e4df / #cfcfc8 | Linien |
| `--color-ink` / `-2` / `-3` | #16181d / #4a4f59 / #7b808a | Text primär/sekundär/Hinweis |
| `--color-brand` / `-ink` / `-soft` | #1f4fd1 / #173ba0 / #e9effd | Primäraktionen, Links, Auswahl |
| `--color-ok` / `-soft` | #137a43 / #e6f4ec | Freigegeben, bezahlt, im Budget |
| `--color-warn` / `-soft` | #a15c00 / #fdf3e2 | Offen, Frist nah, Prognose über Budget |
| `--color-bad` / `-soft` | #b42318 / #fdecea | Abgelehnt, Fehler, Überschreitung |
| `--color-info` / `-soft` | #0b6f8a / #e5f4f8 | Hinweise, Demo-Kennzeichnung |
| Radius | 6 / 8 / 12 px | Eingaben / Buttons / Karten |
| Schrift | Inter, Zahlen in Tabellen mit `tabular-nums`; JetBrains Mono für OZ und Nummern | |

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
