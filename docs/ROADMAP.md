# Roadmap

## Phase 1 – Kernfluss (fertig)
Projekt → Gewerk → Fragenkatalog → LV → Ausschreibung → Einladung → Angebot → Preisspiegel → Vergabe → Nachtrag →
Abschlagsrechnung → Freigabe → Zahlung → Controlling → Bankreport. Siehe [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md).

## Phase 2 – Produktionsreife (nächste Schritte)
- Echter E-Mail-Versand über Worker mit ausdrücklicher Freigabe je Versand (z. B. Postmark/SES, EU-Region)
- Hosting in der EU, verwaltetes Postgres, Objektspeicher, Backups, Monitoring
- Rate-Limit und Sessions in Redis/Postgres, 2-Faktor-Anmeldung, Virenscan
- GAEB DA XML (X81–X86) Import/Export, Excel-Import mit Spaltenzuordnung
- E-Rechnung: Erzeugen von XRechnung ist umgesetzt; offen sind Einlesen eingehender XRechnung/ZUGFeRD, ZUGFeRD-PDF, Prüfung mit dem KoSIT-Validator in der CI, Peppol-Versand
- DATEV: Testimport mit Steuerberatung, Stammdatenexport Kreditoren/Debitoren, Belegbilder (DATEV Unternehmen online)
- Fragenkataloge für alle 49 Gewerke vertiefen (heute 7 tief, Rest generisch)

## Phase 3 – Ausführung
- Aufmaß und Bautagebuch mobil, Fotos mit Ort/Zeit
- Mängelmanagement und Abnahme
- Nachunternehmer-Nachweise: Erfassung und § 48b-Prüfung umgesetzt; offen sind Upload der Bescheinigung, Ablaufwarnung per Benachrichtigung, Mindestlohn-Erklärung
- Bauträger: Sonderwünsche, Abnahmeprotokolle, Gewährleistungsfristen und Bürgschaften je Einheit
- Echtzeit-Nachrichten je Ausschreibung und Auftrag

## Phase 4 – Finanzierung und Netzwerk
- Mittelabruf an die Bank als strukturierter Vorgang (Tabellen bereits angelegt)
- Bankschnittstellen (EBICS/FinTS) nur lesend für Zahlungsabgleich
- Bewertungen nach abgeschlossenem Auftrag, verifizierte Profile, Netzwerk-Empfehlungen
- Abomodelle (Tabelle `subscriptions` vorhanden), Abrechnung über Zahlungsdienstleister

## Phase 5 – KI-Ausbau (immer mit Bestätigung)
- Plan- und Dokumentenauswertung (Mengen als `extracted`, nie automatisch übernommen)
- Angebotsauffälligkeiten im Preisspiegel, Nachtragsplausibilisierung
