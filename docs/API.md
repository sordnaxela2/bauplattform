# Öffentliche API v1 (lesend)

Zweck: Bauträger, Projektentwickler und Handwerksbetriebe übernehmen Daten automatisch in eigene Systeme
(ERP, AVA, Controlling, Buchhaltung, Power BI). Typischer Fall: „alle Angebote, die diese Woche eingegangen sind“.

## Zugang
- Schlüssel unter **Konto → API & Integrationen** (`/app/api-zugang`), nur Inhaber/Administratoren (Recht `api.manage`).
- Format `bpk_<32 Zeichen>`, gehört der **Organisation** (nicht einer Person). Gespeichert wird nur der SHA-256-Hash,
  der Klartext wird einmal angezeigt. Optionales Ablaufdatum, sofortiger Widerruf, „zuletzt genutzt“.
- Bewusst getrennt von persönlichen Zugriffstoken (`bp_…`, z. B. für den MCP-Server): andere Präfixe, andere Tabelle,
  kein gegenseitiger Zugriff.
- Berechtigungen (Scopes): `read:projects`, `read:tenders`, `read:bids`, `read:invoices`.
- Header: `Authorization: Bearer bpk_…`. Höchstens 120 Anfragen pro Minute je Schlüssel (429 mit `Retry-After`).

## Endpunkte (`/api/v1`)
| Methode und Pfad | Scope | Inhalt |
|---|---|---|
| `GET /me` | – | Organisation und Scopes des Schlüssels |
| `GET /projects` | read:projects | Eigene Projekte |
| `GET /tenders?status=&project_id=&updated_since=` | read:tenders | Eigene Ausschreibungen mit Anzahl eingegangener Angebote |
| `GET /tenders/{id}` | read:tenders | Ausschreibung |
| `GET /bids?submitted_from=&submitted_to=&tender_id=&project_id=&status=` | read:bids | Auftraggeber: eingereichte Angebote auf eigene Ausschreibungen; Handwerker: eigene Angebote. Sortiert nach Eingang |
| `GET /bids/{id}` | read:bids | Angebot mit allen Positionen (Menge, EP, GP) |
| `GET /invoices?direction=incoming\|outgoing&issued_from=&issued_to=&status=&project_id=` | read:invoices | Rechnungen mit Beträgen, Einbehalt, Status, SHA-256 |
| `GET /invoices/{id}` | read:invoices | Rechnung mit Positionen, Rechenschritten, Zahlungen |
| `GET /invoices/{id}/xrechnung` | read:invoices | XRechnung 3.0 (UBL-XML) |
| `GET /openapi.json` | öffentlich | OpenAPI 3.1 |

Beispiel Wochenabruf:
```
curl -H "Authorization: Bearer bpk_…" \
  "https://<host>/api/v1/bids?submitted_from=2026-11-23&submitted_to=2026-11-29"
```
`submitted_to` mit reinem Datum schließt den ganzen Tag ein. Zeitpunkte sind ISO 8601.

## Konventionen
- JSON, Beträge in **Cent** (`*_cents`, Integer), Mengen als Dezimal-String, Prozentsätze in Basispunkten (`*_bp`, 100 = 1 %), Währung EUR.
- Listen: `{ "data": [...], "next_cursor": "…" | null }`, `limit` 1–200 (Standard 50). Keyset-Cursor mit Mikrosekunden-Genauigkeit,
  dadurch stabil bei neuen Datensätzen während des Abrufs.
- Fehler: `{ "error": { "code", "message" } }` mit 400, 401, 403 (`insufficient_scope`), 404, 429.
- Mandantentrennung: Datensätze anderer Organisationen antworten mit **404**, nie 403.
- Angebotsentwürfe von Handwerkern sind für Auftraggeber nie sichtbar.

## Noch nicht umgesetzt
- **Webhooks** (z. B. `bid.submitted`, `invoice.payment_released`) mit signierten Zustellungen (HMAC) und Wiederholung.
  Nach Projektregel 5 vorerst nur als Ausgangs-Warteschlange ohne echten Versand denkbar.
- Schreibender Zugriff (LV-Import, Freigaben), Kontrakte/Nachträge als Endpunkte, GAEB-Ausgabe über die API.
- Rate-Limit im Arbeitsspeicher (Einzelinstanz); Produktion: Redis/Postgres.
