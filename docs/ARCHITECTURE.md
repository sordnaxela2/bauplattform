# Architektur

## Überblick
Monolithische Next.js-16-Anwendung (App Router). Server Components lesen direkt über die Service-Schicht, Mutationen
laufen über Server Actions. Keine separate API für die eigene Oberfläche; `src/app/api/*` nur für Downloads und Exporte.

```
Browser ──► Next.js (Server Components, Server Actions, Route Handlers)
              │
              ├─ src/app/actions/*      Eingabe parsen (zod), Actor bestimmen, Service aufrufen, revalidate
              ├─ src/modules/*/service  Fachlogik, Rechteprüfung, Transaktionen, Audit
              ├─ src/lib/*              Geld, Rechte, Session, Rate-Limit, Nummernkreise, Hash
              └─ src/db (Drizzle)  ───► PostgreSQL 16
                                   ───► Dateiablage STORAGE_DIR (lokal; Produktion S3/Supabase Storage)
                                   ───► KI-Anbieter (optional, Anthropic API via fetch)
```

## Schichten
- **Actions** (`src/app/actions`): Muster `withActor(async (actor) => …, "Fehlermeldung")` liefert `ActionResult`
  `{ ok, data?, error?, fieldErrors? }`. Client-Formulare (`ActionForm`, `ActionButton`) zeigen Fehler und leiten bei
  Erfolg auf `redirectTo` weiter (`{data}` wird ersetzt).
- **Services** (`src/modules`): erhalten immer einen `Actor`. Domänen: `questionnaire` (Sichtbarkeit, Formeln, LV-Erzeugung),
  `boq` (LV-Bearbeitung, Bulk-Renummerierung in Blöcken zu 500, Import), `tenders`, `bids`, `contracts`, `invoices`,
  `controlling`, `reporting` (Excel), `documents`, `ai`, `matching` (Gewerk + Entfernung).
- **Autorisierung**: `src/lib/permissions.ts` (Rolle → Recht), `src/lib/authz.ts` (Objektzugriff: Eigentümer,
  eingeladener Bieter, Projektmitglied, Bank mit Freigabe).

## Wichtige Entscheidungen
| Entscheidung | Begründung |
|---|---|
| Server Actions statt REST | Weniger Code, typsicher, Rechteprüfung serverseitig |
| Drizzle + Postgres | SQL-nah, Transaktionen, `numeric` und `bigint` für exaktes Rechnen |
| Geld in Cent, decimal.js | Keine Rundungsfehler; Rundung kaufmännisch an definierten Stellen |
| Kataloge in der DB | Pflege ohne Deployment, Admin-Oberfläche |
| Session-Cookie (jose, HS256) | Einfach, httpOnly, SameSite=Lax; kein Drittanbieter nötig |
| In-Memory-Rate-Limit | Ausreichend für Einzelinstanz; Produktion: Redis/Postgres |
| KI hinter Provider-Abstraktion | Ohne Schlüssel lauffähig (gekennzeichnete Testimplementierung), austauschbar |
| E-Mail nur Postausgang | Kein versehentlicher Versand; späterer Versand über Worker |

## Performance
- LV-Renummerierung als ein `UPDATE … FROM (VALUES …)` je 500 Positionen.
- Import von 520 Positionen inklusive Neuaufbau der Ansicht: ca. 0,6 s (E2E gemessen).
- Indizes auf Fremdschlüsseln und Suchspalten (Status, Organisation, Frist).

## Betrieb (Zielbild)
Hosting in der EU (z. B. Vercel Frankfurt oder Container), verwaltetes Postgres (Supabase/Neon EU), Objektspeicher,
Mail-Versand-Worker, Backups mit Point-in-Time-Recovery, Fehler-Monitoring.
