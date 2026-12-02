# Anforderungen von Bauträgern und Projektentwicklern

Stand: 02.12.2026. Zielgruppe: Bauträger, Projektentwickler und Bestandshalter als Auftraggeber, dazu ihre
Steuerberatung, ihre finanzierende Bank und die beauftragten Handwerksbetriebe.

> **Wichtig:** Alle steuer- und handelsrechtlichen Aussagen in diesem Dokument sind Rechercheergebnisse und
> **nicht fachlich geprüft** (keine Steuer- oder Rechtsberatung). Vor dem Produktivbetrieb müssen sie von einer
> Steuerberatung (Bau/Immobilien) und für die Bankschnittstellen von einer Partnerbank abgenommen werden.
> Mit ⚠️ markierte Punkte sind ausdrücklich offen.

## 1. Wie ein Bauträger arbeitet (und was daraus folgt)

| Beobachtung | Folge für die Plattform |
|---|---|
| Ein Bauträger führt je Bauvorhaben eine eigene Kostenrechnung (oft eigene Projektgesellschaft). Baukosten werden nach DIN 276 und je Vergabeeinheit verfolgt. | Jede Rechnung hängt an Projekt und Auftrag. Export mit Kostenstelle je Projekt (KOST1) und Auftragsnummer (KOST2). |
| Die Buchhaltung macht fast immer eine Steuerkanzlei in DATEV, seltener eigene Systeme (Lexware, SAP, Sage, Odoo). | DATEV-Buchungsstapel (EXTF) ist Pflicht-Export. Weitere Formate später über die gleiche Buchungslogik. |
| Wohnungsverkäufe sind umsatzsteuerfrei (§ 4 Nr. 9a UStG). Ein Bauträger hat daher oft **keinen Vorsteuerabzug**; Baukosten sind für ihn Bruttokosten. ⚠️ | Einstellung „Vorsteuerabzug berechtigt“; ohne Abzug Buchung brutto ohne Steuerschlüssel. Controlling sollte wahlweise brutto rechnen (offen). |
| § 13b UStG (Steuerschuldnerschaft bei Bauleistungen) greift nur, wenn der Empfänger selbst nachhaltig Bauleistungen erbringt. Reine Bauträger sind nach BFH-Rechtsprechung meist **nicht** Steuerschuldner; Generalunternehmer schon. ⚠️ | § 13b ist pro Auftrag einstellbar (vorhanden) und wird in E-Rechnung (Kategorie AE) und DATEV (eigener BU-Schlüssel) abgebildet. Der Auftraggeber muss bestätigen, ob er § 13b-Empfänger ist (Nachweis USt 1 TG offen). |
| Bezahlt wird nach Prüfung in Stufen: Bauleitung (sachlich), kaufmännisch, Zahlungsfreigabe, oft mit Vier-Augen-Prinzip. | Vorhanden. Freigegebene Zahlungen werden als SEPA-Datei für das eigene Banking exportiert. |
| Bauabzugsteuer: Ohne gültige Freistellungsbescheinigung (§ 48b EStG) des Handwerkers muss ein unternehmerischer Auftraggeber 15 % einbehalten und abführen, sonst haftet er. Bagatellgrenze 5.000 € im Jahr (15.000 € bei ausschließlich steuerfreier Vermietung). ⚠️ | Bescheinigungen am Handwerkerprofil, automatische Prüfung bei jeder Rechnung, Sperre im SEPA-Export. Abfrage beim BZSt: offen. |
| Abschlagsrechnungen nach § 632a BGB / VOB/B § 16 sind kumulativ: Leistungsstand gesamt, abzüglich bereits abgerechneter Abschläge und Sicherheitseinbehalt. | Rechenlogik vorhanden (`src/modules/invoices/calc.ts`), E-Rechnung bildet sie summengenau ab. |
| Die finanzierende Bank zahlt Kreditmittel nach Baufortschritt (Mittelabruf) gegen Nachweis der Rechnungen und des Bautenstands. | Bankreport (Excel) vorhanden; strukturierter Mittelabruf mit Rechnungsbelegen offen (Phase 4). |
| Verkauf an Erwerber nach MaBV § 3 Abs. 2 in höchstens 7 Raten aus 13 Bauabschnitten. | Nicht Teil des Einkaufs; eigenes Modul „Erwerberrechnungen nach MaBV“ (offen, siehe 6). |
| Leistungsverzeichnisse kommen aus AVA-Programmen (California, ORCA, RIB iTWO, Nevaris) im Format GAEB DA XML. | GAEB X83/X84 Import/Export (offen, siehe 6). |
| GoBD: Belege unveränderbar, vollständig, nachvollziehbar, 8 bzw. 10 Jahre aufzubewahren, E-Rechnung im Originalformat (XML). | Rechnungen werden bei Einreichung mit SHA-256 festgeschrieben (vorhanden), Exporte protokolliert (neu). Verfahrensdokumentation und Langzeitarchiv offen. |

## 2. E-Rechnung

### Rechtslage (Stand Recherche 12/2026) ⚠️
- **Empfang:** Seit 1.1.2025 müssen alle inländischen Unternehmen E-Rechnungen empfangen können.
- **Ausstellung:** Übergangsphase bis 31.12.2026 (Papier/PDF mit Zustimmung zulässig). Ab **1.1.2027** Pflicht für
  Unternehmen mit Vorjahresumsatz über 800.000 €, ab **1.1.2028** für alle inländischen B2B-Umsätze.
- Eine E-Rechnung ist strukturiert nach EN 16931 (XRechnung, ZUGFeRD ab Profil EN 16931, Peppol BIS). Ein PDF ist
  keine E-Rechnung. Rechtlich maßgeblich ist der XML-Teil.
- Abschlags- und Schlussrechnungen fallen ebenfalls darunter; Kleinbetragsrechnungen bis 250 € sind ausgenommen.
- **XRechnung 3.0.x** ist gültig. KoSIT hat im September 2026 eine Vorversion **XRechnung 4.0** (auf Basis
  EN 16931-1:2026, u. a. neue Felder für Skonto, mehrere Lieferungen, Anhänge) veröffentlicht, final erwartet
  Frühjahr 2027, ältere Version parallel bis voraussichtlich März 2029. → Umstellung einplanen.

Quellen: IHK Düsseldorf „Die E-Rechnung kommt“, Sage „E-Rechnung Pflicht 2027“ (07/2026), cosinex Blog
„XRechnung 4.0 Vorabversion“ (09/2026), e-rechnung-bund.de.

### Umsetzung (dieser Stand)
- **XRechnung (UBL 2.1, CIUS XRechnung 3.0)** für jede eingereichte Rechnung: `GET /api/rechnungen/[id]/xrechnung`
  (Aussteller und Empfänger; fremde Organisationen erhalten 404).
- Typcodes: Abschlagsrechnung 875 (Bau-Abschlagsrechnung), Schlussrechnung 877, Storno 384 mit Bezug auf die Originalrechnung.
- Abbildung der kumulativen Abschlagsrechnung: Positionen mit kumulierter Menge und Vertrags-EP, Nachlass,
  Sicherheitseinbehalt und bereits abgerechnete Abschläge als Abzüge auf Belegebene. Steuerbasis = Nettobetrag dieser Rechnung.
- Gegenprüfung: Weichen Summen von der festgeschriebenen Rechnung um einen Cent ab, wird **keine** Datei erzeugt.
- Pflichtangaben werden vorab mit verständlichen Meldungen geprüft (Anschrift, Steuernummer, Rechnungskontakt mit Telefon,
  E-Mail, IBAN, Leistungszeitraum, bei § 13b beide USt-IdNr.).
- **Validierung:** Beispielrechnungen (Abschlag, Abschlag § 13b, Storno) und alle Demorechnungen bestehen das UBL-2.1-Schema
  sowie die offiziellen Schematron-Regeln EN 16931 und XRechnung 3.0.2 der KoSIT (Konfiguration `validator-configuration-xrechnung` 2024-06-20).
  Prüfen: `XR_OUT=./xr npx vitest run tests/unit/exports.test.ts` bzw. `npx tsx --env-file=.env scripts/export-xrechnung.ts ./xr`,
  dann KoSIT-Validator.

### ⚠️ Offene fachliche Fragen
1. **Sicherheitseinbehalt und Umsatzsteuer:** Die bestehende Rechenlogik zieht den Einbehalt **vor** der Umsatzsteuer ab.
   Nach überwiegender Auffassung mindert ein Sicherheitseinbehalt die Bemessungsgrundlage nicht (Steuer entsteht auf das volle
   Entgelt; Korrektur nach § 17 UStG erst bei Uneinbringlichkeit). Dann müsste der Einbehalt vom Bruttobetrag abgezogen werden
   (in der E-Rechnung z. B. als `PrepaidAmount`/Zahlungshinweis statt als Nachlass). Vor Produktivbetrieb klären und ggf.
   `calc.ts` umstellen. Die E-Rechnung gibt heute exakt die Rechnung wieder.
2. **Anzahlungen:** Versteuerung von Abschlagszahlungen bei Vereinnahmung (§ 13 Abs. 1 Nr. 1a Satz 4 UStG) und Verrechnung
   der Steuer in der Schlussrechnung – mit Steuerberatung abstimmen, ob DATEV-Anzahlungskonten genutzt werden sollen.
3. Typcode 875/877 vs. 326/380: Beide sind in XRechnung 3.0 zulässig; ob die Empfängersysteme der Kunden 875/877 verarbeiten,
   ist zu testen. Fallback ist eine Einstellung.

### Noch nicht umgesetzt
- ZUGFeRD/Factur-X (PDF/A-3 mit eingebetteter CII-XML) – für Empfänger, die „etwas zum Ansehen“ wollen.
- **Empfang externer E-Rechnungen** (Upload/E-Mail-Postfach, XRechnung UBL+CII, ZUGFeRD): Parsen, gegen Vertrag abgleichen,
  in die Rechnungsprüfung übernehmen. Für Bauträger wichtig, weil nicht alle Handwerker über die Plattform abrechnen.
  Hochgeladene XML-Dateien sind nicht vertrauenswürdig (XXE, Größenlimits).
- Versand über Peppol (Access Point eines Dienstleisters).
- XRechnung 4.0 sobald final.

## 3. Buchhaltung (DATEV)

### Umsetzung
- **DATEV-Format EXTF 700, Buchungsstapel (Kategorie 21, Version 13)**, Windows-1252, CRLF, nicht festgeschrieben, damit die Kanzlei prüfen kann.
  `POST /api/export/datev` aus „Buchhaltung & Exporte“ (`/app/buchhaltung`), Recht `accounting.export`.
- Eingangsrechnungen: je Rechnung eine Buchung Bruttobetrag, Soll Aufwandskonto an Kreditor, BU-Schlüssel je Steuerfall
  (Vorsteuer, § 13b, oder leer ohne Vorsteuerabzug). Ausgangsrechnungen: Debitor an Erlöskonto.
- Kreditoren-/Debitorennummern werden je Geschäftspartner dauerhaft vergeben (ab 70000 / 10000, Tabelle `partner_accounts`).
- Kostenstelle KOST1 je Projekt (einstellbar), KOST2 und Auftragsnummer = Vertragsnummer, Leistungsdatum = Ende Leistungszeitraum,
  Fälligkeit, Beleginfo mit Plattform-Beleg-ID, SHA-256 der festgeschriebenen Rechnung und Sicherheitseinbehalt.
- Stornorechnungen erscheinen als Gegenbuchung (Soll/Haben gedreht). Entwürfe und abgelehnte Eingangsrechnungen werden nicht exportiert.
- Prüfungen: Zeitraum innerhalb eines Wirtschaftsjahres, Belegdatum im Zeitraum, Berater-/Mandantennummer gesetzt.
- Jeder Export wird mit Dateiname, Anzahl, Summe, Rechnungs-IDs und SHA-256 protokolliert (`export_runs`) und auditiert.

### ⚠️ Zu verifizieren
- Spaltenreihenfolge und Feldlängen gegen die aktuelle DATEV-Formatbeschreibung (developer.datev.de) und einen Testimport bei einer Kanzlei.
- Kontenvorschläge (SKR03 3100 Fremdleistungen, 8400 Erlöse) und BU-Schlüssel (9, 94, 3, 46) sind Platzhalter. Bei Bauträgern
  werden Baukosten häufig auf Bestandskonten (unfertige Bauten) gebucht.
- Belegbilder: DATEV „Beleglink“/Belegtransfer (DATEV Unternehmen online, API mit Zertifizierung) – offen.

### Noch nicht umgesetzt
- DATEV-Stammdaten-Export (Kreditoren/Debitoren mit Anschrift, IBAN, USt-IdNr.).
- DATEVconnect / DATEV Unternehmen online (Belege + Buchungsvorschläge per API, Marktplatz-Zertifizierung nötig).
- Weitere Formate: Lexware, sevDesk, SAP (IDoc/CSV), Odoo; generischer CSV/Excel-Rechnungsausgangs-/-eingangsbuch-Export.
- Zahlungsabgleich: CAMT.053-Kontoauszüge importieren und Zahlungen automatisch zuordnen.

## 4. Zahlungen und Bank

### Umsetzung
- **SEPA-Überweisungsdatei pain.001.001.09** aus freigegebenen Zahlungsaufträgen (`/app/zahlungen`, `POST /api/export/sepa`).
  Die Plattform zahlt nicht: Die Datei wird im eigenen Banking hochgeladen und dort autorisiert. IBAN-Prüfziffer wird geprüft,
  Texte in den SEPA-Zeichensatz umgeschrieben, Kontrollsumme gesetzt. Exportierte Aufträge sind markiert.
- Rechnungen ohne gültige Freistellungsbescheinigung (über der Bagatellgrenze) sind vom SEPA-Export ausgeschlossen.

### ⚠️ Zu verifizieren
- pain.001.001.09 ist laut DK-Datenformaten seit November 2023 das Standardformat; Annahme durch die jeweilige Bank testen.
  Validierung gegen das ISO-20022-XSD fehlt noch (XSD nicht im Repository).

### Noch nicht umgesetzt
- Bauabzugsteuer-Anmeldung: Betrag 15 % automatisch einbehalten, Überweisung an das Finanzamt des Leistenden, Abrechnungsbeleg an den Handwerker.
- Skonto (Vertrag kennt `cash_discount_bp`/`cash_discount_days`): Zahlbetrag bei Zahlung innerhalb der Frist.
- Mittelabruf an die Bank als Vorgang mit Rechnungsbelegen, Bautenstandsbericht und Freigabe durch die Bank (Tabellen vorhanden).
- EBICS/FinTS nur lesend für den Zahlungsabgleich; Treuhand-/Baukonto-Modelle.

## 5. Weitere Integrationen, die Bauträger erwarten

| Bereich | Anforderung | Stand |
|---|---|---|
| AVA / LV | GAEB DA XML X81–X86 (LV, Angebotsaufforderung, Angebot, Auftrag, Aufmaß X31), Excel | Excel ✅, GAEB ⛔ |
| Aufmaß | REB 23.003 / GAEB X31 als Abrechnungsgrundlage für Abschlagsrechnungen | ⛔ |
| Dokumente | DMS-Anbindung (SharePoint, d.velop, DocuWare), revisionssichere Ablage, Planserver | lokale Ablage ✅, Anbindung ⛔ |
| Nachunternehmer-Nachweise | Freistellungsbescheinigung § 48b ✅, Unbedenklichkeitsbescheinigungen Finanzamt/Krankenkasse/BG, Mindestlohnerklärung mit Ablaufwarnung | teilweise |
| Controlling | Brutto-/Nettosicht je nach Vorsteuerabzug, DIN 276, Kostenstellen | Netto ✅, Brutto ⛔ |
| ERP | REST-API mit API-Schlüsseln je Organisation und Webhooks (Rechnung freigegeben, Zahlung erfasst) | ⛔ |
| Bank | Bankreport Excel ✅, Mittelabruf strukturiert, Bautenstandsbericht | teilweise |

## 6. Empfohlene Reihenfolge der nächsten Schritte
1. Steuerliche Abnahme der Punkte in Abschnitt 2 (Einbehalt vor/nach USt) und 3 (Konten, BU-Schlüssel) – danach `calc.ts` ggf. anpassen.
2. **Empfang externer E-Rechnungen** (XRechnung UBL/CII und ZUGFeRD lesen, Vertragsabgleich) – größter Nutzen für Bauträger ab 2027.
3. ZUGFeRD-Ausgabe (PDF/A-3) für Handwerker, deren Kunden ein Sichtdokument wollen.
4. CAMT.053-Import für automatischen Zahlungsabgleich; Bauabzugsteuer-Einbehalt mit Anmeldung.
5. GAEB DA XML Import/Export und Aufmaß X31.
6. Mittelabruf als Vorgang mit Bank; MaBV-Ratenrechnungen an Erwerber als eigenes Modul.
7. XRechnung 4.0, sobald KoSIT die finale Version veröffentlicht.
