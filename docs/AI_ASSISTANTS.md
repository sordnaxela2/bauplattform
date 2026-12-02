# Eigenen Claude oder ChatGPT verbinden (MCP-Server)

Die Plattform stellt einen MCP-Server (Model Context Protocol) bereit. Damit können Nutzer ihren eigenen KI-Assistenten
(Claude, ChatGPT oder jeden anderen MCP-fähigen Client) verwenden, um Aufträge zu beschreiben und den Stand ihrer
Ausschreibungen abzufragen.

- Endpunkt: `POST /api/mcp` (Streamable HTTP, zustandslos, JSON-Antworten; `GET` liefert 405)
- Code: `src/modules/mcp/server.ts`, `src/app/api/mcp/route.ts`, Schlüssel in `src/modules/apitokens/service.ts`
- Oberfläche: `/app/ki-assistenten` (Anleitung, Schlüssel erstellen/widerrufen)

## Werkzeuge
| Werkzeug | Schlüssel nötig | Wirkung |
|---|---|---|
| `search_services` | nein | Leistungen (Gewerke) nach Stichworten, bevorzugt solche mit Detailfragen |
| `get_questionnaire` | nein | Fragen einer Leistung mit Schlüsseln, Typen, Einheiten, Optionen, Pflicht, Bedingungen |
| `create_job_draft` | nein / ja | Ohne Schlüssel: Gastentwurf + **Einmal-Link** (7 Tage). Mit Schlüssel: Entwurf im Konto (nicht veröffentlicht) |
| `list_my_tenders` | ja | Eigene Ausschreibungen mit Status, Frist, Anzahl Angebote |
| `get_tender_offers` | ja | Angebote einer eigenen Ausschreibung mit Nettosumme und Abstand zum günstigsten, Link zum Preisspiegel |

## Grenzen (bewusst)
- Assistenten können **nichts veröffentlichen, vergeben, freigeben oder bezahlen**. Das passiert nur in der Plattform durch den Nutzer.
- Alle Eingaben sind nicht vertrauenswürdig: Antworten werden gegen den Fragenkatalog geprüft (`sanitizeAiAnswers`),
  Ungültiges wird verworfen und dem Assistenten zurückgemeldet. Kontaktdaten werden aus Titel/Beschreibung entfernt.
- Übernommene Werte tragen die Herkunft `ai_suggested`. Im Gast-Assistenten muss der Nutzer sie bestätigen, bevor er abschicken kann.
- Rate-Limits: 120 Aufrufe/Minute je Schlüssel bzw. IP, Entwürfe 10/Stunde (ohne Schlüssel) bzw. 30/Stunde (mit Schlüssel).
- Persönliche Schlüssel (`bp_…`) werden nur als sha256 gespeichert, einmalig angezeigt, sind widerrufbar und haben
  die Rechte der Rolle des Nutzers. Erstellen, Widerrufen und Entwürfe werden im Audit-Log protokolliert.

## Einrichtung
**Claude.ai / Claude Desktop:** Einstellungen → Konnektoren → „Eigenen Konnektor hinzufügen“ → URL `https://<host>/api/mcp`
(ohne Anmeldung: Entwurf mit Link).

**Claude Code:** Schlüssel unter `/app/ki-assistenten` erstellen, dann
`claude mcp add --transport http bauplattform https://<host>/api/mcp --header "Authorization: Bearer bp_…"`.

**ChatGPT:** Einstellungen → Apps & Konnektoren → Entwicklermodus → Konnektor mit URL `https://<host>/api/mcp`, Authentifizierung „Keine“.

Die Basis-URL in Links kommt aus `PUBLIC_BASE_URL` (sonst aus der Anfrage). Der Server muss öffentlich per HTTPS
erreichbar sein, damit Claude.ai oder ChatGPT ihn aufrufen können; eine lokale Instanz (`localhost`) erreicht nur Claude Code/Desktop auf demselben Rechner.

## Noch nicht verfügbar
OAuth-Anmeldung direkt aus Claude.ai/ChatGPT (dann wären kontobezogene Werkzeuge auch dort nutzbar), Bildauswertung
hochgeladener Fotos, Werkzeuge zum Nachtrag/Rechnungen.
