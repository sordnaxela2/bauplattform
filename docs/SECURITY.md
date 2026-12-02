# Sicherheit und Datenschutz

## Authentifizierung
- Passwörter mit bcrypt (Kostenfaktor 12), Mindestlänge 10.
- Session als signiertes JWT (jose, HS256, `SESSION_SECRET` ≥ 32 Zeichen) im Cookie `bp_session`:
  httpOnly, SameSite=Lax, in Produktion `secure`.
- Anmeldesperre: 10 **Fehl**versuche je E-Mail in 10 Minuten; erfolgreiche Anmeldung setzt den Zähler zurück.
  Registrierung: 5 Versuche je Stunde. KI-Aufrufe: 20 je Minute und Nutzer.
- Offene Weiterleitungen verhindert: `next` nur, wenn es mit `/` und nicht mit `//` beginnt.

## Autorisierung und Mandantentrennung
- Jede Server Action ermittelt den `Actor` aus der Session; Client-Eingaben zu Organisation oder Rolle werden ignoriert.
- Rollenrechte (`src/lib/permissions.ts`):

| Rolle | Rechte |
|---|---|
| owner, admin | alle 13 |
| project_manager | Projekte, Ausschreibung, Vergabe, Angebote, Nachträge stellen/entscheiden, Rechnung erstellen, technische und kaufmännische Prüfung, Controlling, Finanzierung |
| site_manager | Nachtrag stellen, technische Prüfung, Controlling, Angebote, Rechnung erstellen |
| architect | Ausschreibung, Nachträge entscheiden, technische Prüfung, Controlling |
| commercial | kaufmännische Prüfung, Zahlungsfreigabe, Controlling, Finanzierung, Rechnung erstellen |
| accountant | Zahlungsfreigabe, Controlling, Rechnung erstellen |
| member | Angebote, Nachtrag stellen, Rechnung erstellen |
| viewer | nur lesen |

- Objektzugriff (`src/lib/authz.ts`): Eigentümerorganisation, eingeladener oder bietender Auftragnehmer,
  Projektmitglied, Bank nur mit ausdrücklicher Projektfreigabe. Fremde Objekte liefern **404**.
- **Vier-Augen-Prinzip**: Wer kaufmännisch freigegeben hat, darf die Zahlung nicht freigeben (serverseitig geprüft, E2E-getestet).
- Statusautomaten verhindern unzulässige Übergänge (z. B. keine Zahlung vor Freigabe, kein LV-Edit nach Veröffentlichung).

## Uploads (nicht vertrauenswürdig)
- Typprüfung anhand der **Magic Bytes**, nicht der Endung: PDF, PNG, JPEG, WEBP, XLSX/DOCX, XLS, DWG, DXF/XML/CSV
  (mit Erkennung eingebetteten HTMLs). Maximal 20 MB.
- Speicherung unter zufälligem Schlüssel; Pfad wird per Regex geprüft (kein Path Traversal).
- Auslieferung nur als Download (`Content-Disposition: attachment`) mit `X-Content-Type-Options: nosniff` und
  `Content-Security-Policy: sandbox`. Zugriff nur nach Objektprüfung.

## KI
- Eingaben an die KI gelten als Daten, nie als Anweisungen. Ausgaben werden mit zod validiert, auf bekannte Gewerke
  beschränkt, als `ai_suggested` markiert und müssen vom Nutzer bestätigt werden.
- Die KI berechnet keine Beträge, Mengen oder Freigaben. Rechnungshinweise sind reine Hinweise.
- Jeder Aufruf wird in `ai_requests` protokolliert (ohne Schlüssel). Ohne `ANTHROPIC_API_KEY` läuft eine
  gekennzeichnete Testimplementierung.

## Keine realen Außenwirkungen
- E-Mails werden nur in `email_outbox` mit Status `not_sent_demo` abgelegt, nie versendet.
- Zahlungen werden ausschließlich manuell erfasst; es gibt keine Zahlungsschnittstelle.
- Keine Veröffentlichung auf fremden Plattformen.

## Nachvollziehbarkeit
- `audit_logs` für Anmeldung, Veröffentlichung, Vergabe, Nachträge, Rechnungsprüfungen, Zahlungen, Budgetänderungen,
  Bankfreigaben und Bankreport-Abrufe.
- Vertrags-, Angebots- und LV-Versionen sowie freigegebene Rechnungen mit sha256 festgeschrieben.

## Datenschutz (DSGVO)
- Nur Demodaten in Entwicklung (`*.demo.bau`), keine produktiven Kundendaten.
- Datensparsamkeit: IBAN und USt-IdNr. nur bei Auftragnehmern für die Abrechnung, mit Formatprüfung.
- Geplant: Auftragsverarbeitungsverträge, Löschkonzept, Datenexport je Organisation, Hosting in der EU.

## Offene Punkte vor Produktion
CSRF-Schutz zusätzlich zur Origin-Prüfung von Next.js bewerten, Rate-Limit nach Redis/Postgres, Virenscan für Uploads,
2-Faktor-Anmeldung, Content-Security-Policy für die gesamte App, Penetrationstest.

## Gastentwürfe und externe KI-Assistenten
- Gastentwürfe: Zugriff nur mit zufälligem Token im httpOnly-Cookie `bp_guest`, gespeichert als sha256; 30 Tage Ablauf;
  Anlegen 30/Stunde je IP; Uploads nur Bilder/PDF mit Magic-Byte-Prüfung; Kontaktdaten in der Beschreibung werden blockiert.
- Übernahme ins Konto nur durch Registrierung oder Anmeldung eines Auftraggebers mit Recht `tender.manage`; Handwerks- und Bankzugänge werden abgelehnt.
- Einmal-Links aus Claude/ChatGPT: nur Hash gespeichert, 7 Tage gültig, beim Einlösen wird ein neues Cookie-Token erzeugt und der Link entwertet.
- MCP-Server: keine Werkzeuge mit Außenwirkung (kein Veröffentlichen, Vergeben, Freigeben, Bezahlen). Persönliche Schlüssel
  nur als Hash, widerrufbar, Rechte der Rolle, Mitgliedschaft wird bei jedem Aufruf geprüft. Details: [AI_ASSISTANTS.md](AI_ASSISTANTS.md).
