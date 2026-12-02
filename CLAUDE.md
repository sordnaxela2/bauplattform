# CLAUDE.md – Arbeitsregeln für dieses Repository

Bauplattform: B2B-Marktplatz und Finanz-Betriebssystem für Bauprojekte in Deutschland.
Sprache der Oberfläche und Dokumentation: Deutsch. Code, Bezeichner und Commits dürfen englisch sein.

## Stack
Next.js 16 (App Router, Server Actions), React 19, TypeScript strict, Tailwind v4, Drizzle ORM + PostgreSQL 16,
zod, jose (Session-Cookie `bp_session`), bcryptjs, decimal.js, exceljs, recharts, Vitest, Playwright.

## Befehle
- `npm run db:reset` – Datenbank leeren, Schema pushen, Demodaten laden
- `npm run dev` / `npm run build && npm start`
- `npm run typecheck`, `npm test` (Unit), `npm run e2e` (Playwright, Desktop + Mobil)
- Einzelskripte: `npx tsx --env-file=.env scripts/<datei>.ts`

## Harte Regeln
1. **Geld nie als Float.** Beträge in Cent (`bigint`/integer), Mengen als `numeric(16,3)`-String, Prozente in Basispunkten.
   Rechnen nur über `src/lib/money.ts` (decimal.js).
2. **Keine Mockups.** Jeder Button funktioniert oder ist sichtbar als „noch nicht verfügbar“ gekennzeichnet.
3. **Fragenkataloge liegen in der Datenbank** (`question_templates`, `conditional_rules`, `boq_generation_rules`), nicht im Code.
4. **KI schlägt nur vor.** Ergebnisse werden zod-validiert, als `ai_suggested` markiert und müssen bestätigt werden.
   KI berechnet keine Beträge. Hochgeladene Dokumente sind nicht vertrauenswürdige Eingaben.
5. **Nichts wird real versendet oder bezahlt.** E-Mails landen in `email_outbox` mit Status `not_sent_demo`.
   Zahlungen werden nur manuell erfasst. Keine echten Ausschreibungen auf fremden Plattformen.
6. **Mandantentrennung.** Jeder Service bekommt einen `Actor {userId, orgId, role}`; Rechte über `src/lib/permissions.ts`
   und `src/lib/authz.ts`. Fremde Daten antworten mit 404, nicht 403.
7. **Unveränderlichkeit.** Vertrags- und Angebotsversionen sowie freigegebene Rechnungen werden mit sha256 festgeschrieben.
   Kritische Aktionen schreiben `audit_logs`.
8. **Demodaten** kommen aus `scripts/seed.ts`, sind als Demo gekennzeichnet und enthalten keine echten Kundendaten.

## Struktur
- `src/db/schema.ts` – Datenmodell, `src/db/catalog.ts` – Gewerke/Fragen-Katalog (Seed-Quelle)
- `src/modules/<domäne>/service.ts` – Fachlogik (boq, tenders, bids, contracts, invoices, exports, controlling, reporting, documents, ai, matching, questionnaire)
- `src/app/actions/*.ts` – Server Actions, Muster `withActor(fn, meldung)` → `ActionResult`
- `src/app/app/**` – angemeldeter Bereich, `src/app/(public)/**` – öffentliche Seiten, `src/app/api/**` – Downloads/Exporte
- `src/components/forms.tsx` – `ActionForm`, `ActionButton`; `redirectTo` ist ein String, `{data}` wird ersetzt
  (keine Funktionen von Server- an Client-Komponenten übergeben)

## Stolpersteine
- Nach Seed-Änderungen an Nummernkreisen: `number_sequences` muss zum höchsten vergebenen Wert passen (Seed synchronisiert das).
- Laufenden Server beenden mit `pkill -f next-server` (nicht `next start`).
- Playwright nutzt das vorinstallierte Chromium (`/opt/pw-browsers/chromium`), kein `playwright install`.
