# Technische Anforderungen, Software-Landschaft und Bankreporting

Stand: 02.12.2026 · **Abgrenzung (Entscheidung Alex, 02.12.2026): Vertrieb und MaBV-Erwerberzahlungen sind nicht Teil
der Plattform. Die Plattform ist fürs Bauen da** (Vergabe, Ausführung, Abrechnung mit Handwerkern, Controlling, Bank-Mittelabruf
für die Baukosten). MaBV und Verkaufsstand stehen unten nur als Kontext, weil Banken danach fragen.

Ergänzt [COMPETITOR_RESEARCH.md](COMPETITOR_RESEARCH.md) und die Exportanforderungen aus PR #1
(XRechnung, DATEV, SEPA, Bauabzugsteuer, API v1). Methode: öffentliche Websites, Hilfecenter, Handbücher, Fachartikel,
Behördenseiten. Keine Konten angelegt, keine Formulare abgeschickt, keine Testaufträge.

**Legende** (wie in der Wettbewerbsanalyse)
- 🟢 **Beobachtet**: in der genannten Quelle selbst gelesen.
- 🟡 **Selbstangabe**: Aussage eines Anbieters oder Dienstleisters mit Eigeninteresse.
- 💭 **Eigene Einschätzung / eigenes Wissen**: nicht durch eine gelesene Quelle belegt, vor Umsetzung prüfen.
- ⚪ **Offen**: gesucht, aber nicht belegt.

> Rechtliche und steuerliche Aussagen sind Rechercheergebnisse, keine Rechts- oder Steuerberatung. Vor dem
> Produktivbetrieb mit Steuerberatung (Bau/Immobilien), Datenschutzberatung und einer Partnerbank abnehmen.

---

## 1. Kurzfassung

1. **Banken bekommen heute PDF und Excel, keine Schnittstelle.** In keiner Quelle fanden wir einen Datenstandard oder eine
   API für Mittelabrufe. Banken pflegen Bauträgerkredite in eigener Software (z. B. abakusBT, Foconis-GDix) oder Excel und
   tippen die Daten des Bauträgers ab bzw. importieren Excel. 🟢 Das ist die größte Chance: ein strukturierter, prüfbarer
   Mittelabruf mit Belegen und Bautenstand, den die Bank lesend abrufen kann.
2. **Pflicht-Schnittstellen für Auftraggeber:** GAEB DA XML (X83/X84/X86), E-Rechnung empfangen und prüfen (XRechnung UBL/CII,
   ZUGFeRD), DATEV (EXTF heute, Rechnungsdatenservice 1.0 als Partnerlösung später), SEPA pain.001, camt.053.
3. **Pflicht-Schnittstellen für Handwerker:** GAEB-Angebot (X84) aus der eigenen Software bzw. Bepreisen online, E-Rechnung
   erzeugen, Export an Lexware/sevdesk/DATEV. Handwerkersoftware (HERO, Plancraft, Lexware, STREIT) spricht GAEB, DATANORM,
   IDS Connect, DATEV. 🟢
4. **Rechtlicher Rahmen:** E-Rechnungspflicht (Ausstellung ab 2027/2028), GoBD (Originalformat XML, Unveränderbarkeit,
   Verfahrensdokumentation), Bauabzugsteuer (15 %, Prüfung der Freistellung beim BZSt), MaBV (max. 7 Raten aus 13 Abschnitten),
   Formvorschriften (Kündigung Bauvertrag schriftlich, Verbraucherbauvertrag Textform, Bauträgervertrag notariell). 🟢/💭
5. **Wettbewerbslücke bestätigt:** Die einzige gefundene Software, die Kosten, Nachunternehmerrechnungen und MaBV-Erwerberraten
   verbindet (MaBV/Vertrieb ist bei uns bewusst nicht im Umfang), ist DATEX AMADEUS X (Windows, optional gehostet, nicht webbasiert, ab 3.050 € je Arbeitsplatz 🟡). Cloud-Tools
   decken jeweils nur einen Teil ab (Cosuno Vergabe, Alasco Controlling/Finanzierung, Capmo/PlanRadar Ausführung).

---

## 2. Welche Software nutzt welche Seite?

### 2.1 Auftraggeber: Bauträger, Projektentwickler, Architekten, Planer

| Zweck | Typische Produkte | Austauschformate | Quelle |
|---|---|---|---|
| AVA (Ausschreibung, Vergabe, Abrechnung) | ORCA AVA, RIB iTWO, NEVARIS Build, CaliforniaX (G&W), SIDOUN KIAVA/Globe, NOVA AVA, AVA.relax, Avanti (SoftTech), Phase0 | GAEB DA XML, GAEB 90/2000, Excel, IFC, ÖNORM | 🟢 ki-syndikat.de/ava-software-vergleich (09/2026), baulinks.de Bausoftware-Markt |
| Kaufmännisches Projektmanagement Bauträger | DATEX AMADEUS X | DATEV (zertifiziert), DTA/Electronic Banking, Excel; GAEB/XRechnung nicht genannt | 🟢 Broschüre 11/2026, softguide.de (08/2026) |
| Projekt-Finanzcontrolling | Alasco | SAP, DATEV, Addison, sevDesk, camt.053, Public API | 🟢 alasco.com, support.alasco.de |
| ERP Bau / Immobilien | Nevaris Finance, enventa Construct, Biquanda, KUMAVISION, SAP | DATEV, E-Rechnung | 🟡 baulinks.de |
| Buchhaltung | fast immer Steuerkanzlei mit DATEV | DATEV-Buchungsstapel (EXTF), DATEV-Datenservices | 🟢 (siehe Abschnitt 4.3) |
| Ausführung / Bauleitung | Capmo, PlanRadar, Dalux, BauMaster, Craftnote | Open API, Microsoft 365 | 🟢 capmo.com, planradar.com |

**AVA-Preise** 🟡 (Anbieterangaben über ki-syndikat, Stand 09/2026): ORCA AVA 828–2.388 €/Jahr je Erstlizenz; NOVA AVA
49–129 €/Monat; Phase0 80–160 €/Nutzer/Monat; RIB, NEVARIS, CaliforniaX auf Anfrage.

💭 **Folge:** Architekten und Bauträger erstellen das LV weiter in ihrer AVA. Die Plattform muss ein GAEB-LV **annehmen**
(X81/X83) und Angebote als X84 sowie den Auftrag als X86 **zurückgeben** können, sonst wird sie zur Doppelerfassung.
Eigene LV-Erstellung (unser Wizard) ist für Auftraggeber ohne AVA (kleine Bauträger, Bestandshalter) gedacht.

### 2.2 Auftragnehmer: Handwerksbetriebe und Nachunternehmer

| Zweck | Typische Produkte | Schnittstellen | Quelle |
|---|---|---|---|
| Handwerker-ERP (Angebot → Rechnung) | HERO, openHandwerk, Plancraft, blue:solution smarthandwerk, WinWorker, STREIT V.1, Label, TopKontor, Das Programm, ToolTime, CraftOS | GAEB, DATANORM, UGL, IDS Connect, DATEV, Lexware Office | 🟢 handwerksblatt.de (06/2026) |
| Rechnung und Buchhaltung (Kleinbetriebe) | Lexware Office / Lexware handwerk, sevdesk | DATEV-Datenservices, GAEB (nur Lexware handwerk premium) | 🟢 lexware.de FAQ |
| Aufträge finden | MyHammer, Check24, Blauarbeit, Cosuno (Bieter), Ausschreibungsportale | – | 🟢 siehe Wettbewerbsanalyse |

**Beobachtete Details**
- HERO: Starter 29 €, Pro 39 € je Nutzer/Monat bei 12 Monaten, App-Zugang 14–19 € 🟡 (trusted.de, Stand unklar). Schnittstellen
  IDS Connect, DATEV, Lexware Office, GAEB, DATANORM, UGL 🟢 (handwerksblatt.de).
- Lexware handwerk premium: GAEB 90 und GAEB 2000 (1.0–1.2), **nicht** GAEB DA XML 3.x; Ablauf D83 einlesen → bepreisen → D84
  ausgeben, D86 übernehmen 🟢 (lexware.de FAQ). → Wir müssen auch ältere GAEB-Formate tolerieren oder Excel anbieten.
- Plancraft arbeitet mit Cosuno zusammen (kostenloser Bietereintrag, 10 % Rabatt auf Premium); eine technische Schnittstelle ist
  nicht beschrieben 🟢.
- ⚪ Marktanteile oder Nutzerzahlen für AVA- und Handwerkersoftware haben wir in keiner Quelle gefunden.

💭 **Folge:** Ein Handwerker bepreist ein LV entweder online bei uns oder in seiner Software (GAEB X84 / Excel zurück). Die
Rechnung muss als E-Rechnung zu uns kommen können, auch wenn sie in HERO oder Lexware erstellt wurde. Unsere eigene
Rechnungssoftware ist ein Angebot, kein Zwang; sonst verlieren wir alle Betriebe mit bestehender Software.

---

## 3. Integrationspunkte entlang des Prozesses

| Schritt | Auftraggeber-System | Plattform | Handwerker-System | Format |
|---|---|---|---|---|
| LV erstellen | AVA | LV importieren oder im Wizard erzeugen | – | GAEB X81/X83, Excel |
| Ausschreiben | – | Einladung, Unterlagen | – | E-Mail-Link, PDF, GAEB X83 |
| Angebot | – | Online bepreisen oder Datei hochladen | Handwerker-ERP | GAEB X84 (auch D84/P84), Excel, PDF |
| Preisspiegel / Vergabe | AVA (Rückgabe) | Preisspiegel, Vergabevermerk | – | GAEB X86, PDF |
| Vertrag | – | Vertragsversion mit Hash | – | PDF, Signatur (Abschnitt 5.4) |
| Aufmaß | AVA | Aufmaß je Position | Handwerker-ERP | REB 23.003 / GAEB X31 💭, Excel |
| Abschlagsrechnung | – | Rechnung erzeugen oder empfangen | Handwerker-ERP | XRechnung (UBL/CII), ZUGFeRD |
| Prüfung / Freigabe | – | 3 Stufen, Vier-Augen | – | – |
| Zahlung | Online-Banking | SEPA-Datei, Zahlungsabgleich | – | pain.001, camt.053 |
| Buchhaltung | DATEV (Kanzlei) | Export | Lexware/sevdesk/DATEV | EXTF, Rechnungsdatenservice 1.0 |
| Bank | – | Mittelabruf, Bankansicht | – | PDF/Excel heute; Lesezugang |
| Erwerber (MaBV) – *nicht im Umfang* | AMADEUS / Excel | – | – | – |

---

## 4. Technische Anforderungen im Detail

### 4.1 GAEB DA XML
- Aktuell freigegeben: **GAEB DA XML 3.3 (Ausgabe 2023-01)**; 3.4 (Ausgabe 2026-03) als Beta 🟢 (streit-software.de unter Verweis
  auf gaeb.de; DIN 18290 Ausgabe 2023-11 nennt „ab XML 3.3“ laut bauprofessor.de).
- Phasen 🟢 (streit-software.de): X80 universell, X81 Leistungsbeschreibung, X82 Kostenanschlag, X83 Angebotsaufforderung,
  X84 Angebotsabgabe, X85 Nebenangebot, X86 Auftragserteilung, X89 Rechnung (X89B rechnungsbegründende Unterlagen).
  X31 Mengenermittlung/Aufmaß: 💭 bekannt, in den gelesenen Quellen nicht belegt.
- Endungen: D = GAEB 90, P = GAEB 2000, X = GAEB DA XML 🟢.
- Zertifizierung: BVBS-Siegel „AVA 3.3“ / „Bauausführung 3.3“ (Cosuno, RIB 4.0) 🟡. 💭 Für Auftraggeber ein Vertrauenssignal; für
  den Start reicht ein Test mit Dateien aus ORCA, California und RIB.
- Cosuno unterstützt bestimmte Positionstypen nicht (Zuschlags-, Ausführungs-, Wiederholungsbeschreibungen) 🟢 → realistisch
  starten und nicht Unterstütztes beim Import klar melden.

**Mindestumfang für uns** 💭: Import X81/X83 (LV mit Hierarchie, Positionen, Langtexten, Einheiten, Mengen), Export X83 an
Bieter, Import X84 vom Bieter (Preise je OZ), Export X86 an Auftraggeber-AVA, Toleranz für D83/D84 und P83/P84.
Hochgeladene XML-Dateien sind nicht vertrauenswürdig (XXE aus, Größenlimit, Schema-Prüfung).

### 4.2 E-Rechnung
- Empfang seit 1.1.2025 Pflicht; Ausstellung ab 1.1.2027 (Vorjahresumsatz > 800.000 €), ab 1.1.2028 für alle 🟢 (Grant Thornton
  05/2026, IHK, Sage).
- Eingehende E-Rechnungen im **empfangenen Originalformat** unveränderbar aufbewahren, Validierung im Original, Nachweise der
  Prüfschritte speichern; ein Archiv mit reiner Sichtprüfung reicht nicht (BMF-Schreiben 14.7.2025, nach Grant Thornton) 🟢.
- **Peppol** ist ein Übertragungsweg (Vier-Ecken-Modell, Access Points, Teilnehmer-ID 9930 + USt-IdNr.), für B2B in Deutschland
  aber nicht vorgeschrieben 🟢/💭 (e-rechnung-bund.de nennt keine B2B-Pflicht). → E-Mail-Empfang und Upload genügen für den Start;
  Peppol später über einen Access-Point-Dienstleister.
- Stand Plattform: XRechnung-Ausgabe in PR #1 vorhanden. Offen: Empfang und Prüfung externer E-Rechnungen, ZUGFeRD-Ausgabe,
  XRechnung 4.0 (Vorversion 09/2026).

### 4.3 DATEV
Drei Wege 🟢 (Lexware-Hilfe 08/2026, Candis, DATEV-Shop):
| Weg | Was wird übertragen | Für wen | Voraussetzung |
|---|---|---|---|
| Buchungsstapel-Datei (EXTF/CSV) | Buchungen | alle Kanzleien | keine Partnerschaft (in PR #1 umgesetzt) |
| Belegbilderservice | nur PDFs | Kanzlei bucht selbst ab | DATEV Unternehmen online |
| **Rechnungsdatenservice 1.0** | Belegbild + strukturierte Belegdaten, Vorkontierung, Zahlungsinfo → Buchungsvorschläge | Unternehmen, deren Kanzlei bucht (typisch Bauträger) | Kanzlei-Vertrag Art.-Nr. 92222 (ab ca. 2 €/Monat 🟡), erweiterte Bearbeitung in DUo, SmartLogin, **Anbindung als Partnerlösung** |
| Buchungsdatenservice | Buchungsstapel + Stammdaten + Belege | Selbstbucher | Art.-Nr. 91001 |

DATEV-Partnerschaft 🟢: „Schnittstellen Partner“ setzt einen umgesetzten Datenservice mit bestehenden Kunden **und drei
Referenzkunden** voraus; danach Prüfung, Gespräche, technische Prüfung gegen die Schnittstellenvorgaben. Ohne Partnerschaft:
Doku im Developer-Portal und Label „DATEV-Datenservice“. Informationssicherheits-Zertifikat Pflicht für Premium Partner,
für Schnittstellen Partner empfohlen.
💭 **Folge:** EXTF-Export jetzt (vorhanden in PR #1), Rechnungsdatenservice 1.0 als Ziel, sobald drei Bauträger-Kunden mit
DATEV-Kanzlei aktiv sind.

### 4.4 Bank- und Zahlungsformate
- SEPA-Überweisung pain.001.001.09 (in PR #1). Kontoauszug **camt.053** für den Zahlungsabgleich: Alasco unterstützt nur camt.053
  (Beta, keine Teilzahlungen) 🟢 → camt.053 genügt als erstes Format; MT940 ist 💭 auslaufend.
- EBICS/FinTS/PSD2-Kontozugriff: 💭 erst nach camt.053-Upload, nur lesend.

### 4.5 Bauabzugsteuer (§§ 48 ff. EStG)
- 15 % vom **Bruttobetrag** einbehalten und abführen, wenn keine gültige Freistellungsbescheinigung vorliegt; gilt für
  unternehmerische Leistungsempfänger 🟢 (finanzamt.nrw.de; Beispiel 19.040 € brutto → 2.856 €).
- Bagatellgrenze 5.000 € je Leistendem und Jahr, 15.000 € bei ausschließlich steuerfreier Vermietung; private Vermieter erst
  ab mehr als zwei Wohnungen 🟢.
- Freistellung gilt höchstens 3 Jahre, bei neuen Betrieben oft nur rund 1 Jahr 🟢 (bauprofessor.de).
- **Online-Prüfung beim BZSt:** https://eibe.bff-online.de/eibe 🟢 (verlinkt von finanzamt.nrw.de). ⚪ Eine maschinelle
  Schnittstelle haben wir nicht gefunden → Prüfung als Pflichtschritt mit Datum und Prüfer dokumentieren.

### 4.6 GoBD und Aufbewahrung
- Nachvollziehbarkeit, Vollständigkeit, zeitgerechte Erfassung, Ordnung, Unveränderbarkeit; Verfahrensdokumentation für alle
  Schritte inklusive Mappings, Berechtigungen und privilegierter Nutzer 🟢 (Grant Thornton, AWS-Leitfaden).
- Technisch: unveränderbarer Objektspeicher (z. B. Object Lock im Compliance-Modus), Audit-Logs unveränderbar, Export für die
  Betriebsprüfung (Datenzugriff muss Export der E-Rechnungen umfassen) 🟢.
- Aufbewahrung 8 Jahre (Buchungsbelege) bzw. 10 Jahre (Bücher, Abschlüsse) 💭 (nicht in den gelesenen Quellen bestätigt).
- Stand Plattform: SHA-256 bei Einreichung ✅, Exportprotokoll (PR #1) ✅; Langzeitarchiv und Verfahrensdokumentation ⛔.

### 4.7 Formvorschriften und Signaturen
- Kündigung eines Bauvertrags: **Schriftform** (§ 650h BGB), Textform reicht nicht, nicht abdingbar 🟢 (Haufe-Kommentar).
  Ein Vorschlag, auf Textform abzusenken, lag 2024 in der Verbändeanhörung (GDV-Stellungnahme 08/2024) ⚪ Umsetzung nicht belegt.
- Verbraucherbauvertrag: mindestens **Textform** (§ 650i Abs. 2 BGB), 14 Tage Widerruf (§ 650l) 🟢 (Haufe).
- Bauvertrag zwischen Unternehmen: grundsätzlich formfrei; Bauträgervertrag notariell (§ 311b BGB) 💭.
- Signaturstufen 🟢 (IHK Rhein-Neckar, iBau): einfache Signatur (Klick/Scan) für formfreie Verträge; fortgeschrittene (FES)
  manipulationssicher und zuordenbar; **qualifizierte (QES)** ersetzt die Schriftform.
- 💭 **Folge:** Auftrag zwischen Unternehmen per Bestätigung in der Plattform mit Versionshash und Audit (vorhanden) reicht
  als Beweis. Für Kündigungen und alles mit Schriftform: QES über einen Vertrauensdiensteanbieter anbinden oder ausdrücklich
  „Papier/QES außerhalb der Plattform“ verlangen.

### 4.8 Datenschutz, Hosting, Sicherheit 💭
(Eigenes Fachwissen, in dieser Runde nicht neu recherchiert; deckt sich mit [SECURITY.md](SECURITY.md).)
- Hosting in der EU, bevorzugt Deutschland; Auftragsverarbeitungsvertrag (Art. 28 DSGVO) mit Kunden; Unterauftragsverarbeiter
  (Hosting, E-Mail, KI-Anbieter) offenlegen; Löschkonzept, das GoBD-Fristen berücksichtigt.
- Wettbewerber werben mit ISO 27001 und EU-Hosting (Alasco 🟡), Cosuno sichert Premium 99 % Verfügbarkeit zu 🟢. DATEV verlangt
  von Premium Partnern ein Informationssicherheits-Zertifikat 🟢. → ISO 27001 oder BSI C5 mittelfristig einplanen.
- Banken als Nutzer: Lesezugang je Projekt, Protokoll jedes Abrufs (vorhanden), 2-Faktor-Anmeldung (offen).

### 4.9 Nachunternehmer-Nachweise
Freistellungsbescheinigung § 48b, Unbedenklichkeitsbescheinigungen (Finanzamt, Krankenkasse, BG), Mindestlohn-Erklärung,
Präqualifikation (PQ-Verzeichnis) mit Ablaufwarnung 💭. Cosuno bietet Zertifikatsverwaltung schon im kostenlosen Bieterpaket 🟢,
BuildingConnected ein eigenes Präqualifikationsprodukt (TradeTapp) 🟢.

---

## 5. Bankreporting und Mittelabruf

### 5.1 Zwei verschiedene Fälle
| | Bauträger-/Projektfinanzierung | Private Baufinanzierung |
|---|---|---|
| Kreditnehmer | Bauträger / Projektgesellschaft | Bauherr oder Erwerber |
| Auszahlung | nach Baufortschritt und Mittelverwendungsnachweis | nach MaBV-Raten (Kauf vom Bauträger) oder nach Rechnungen (Eigenbau) |
| Nachweise | Rechnungen der Gewerke, Bautenstandsbericht eines unabhängigen Prüfers, Kosten- und Vergabestand, Verkaufsstand | Bautenstandsbestätigung (Architekt/Bauleiter auf Bankformular), Rechnungen, Fotos |
| Quelle | 🟢 schneidertheissing.de, der-bank-blog.de, WKO-Folien | 🟢 ING, Dr. Klein |

### 5.2 Was Banken bei Bauträgerfinanzierungen prüfen
- **Vor der ersten Auszahlung** (Conditions Precedent): Eigenkapitalnachweis, Vorverkaufs-/Vorvermietungsnachweis, Genehmigungen,
  GU-/Einzelgewerkeverträge, Versicherungen, Besicherung 🟢 (WKO-Folien, österreichische Sicht). Eigenkapital wird **vor** dem
  Kredit eingesetzt; Bankensoftware warnt bei Verwendungsnachweisen, solange die Eigenkapitalsumme fehlt 🟢 (abakusBT-Handbuch).
- **Kreditbeschluss-Daten** in der Bankensoftware 🟢 (abakusBT-Handbuch): Kalkulation in Hauptkategorien, Werkverträge,
  Verkaufsauflage in %, Schwelle „Rechnungsnachweis ab“ Betrag X, Auflagen mit Erfüllungsdatum, Einheiten und Kaufverträge,
  Kontoumsätze, Sicherheiten. Kennzahlen: Verkaufserlös je m², Verkaufsstand, Restkredit, Restbeleihung je m² 🟡 (softguide).
- **Frühwarnindikatoren** 🟡 (der-bank-blog, Werbung Foconis): Kostensteigerung, Terminverschiebung, hohe Linienauslastung,
  niedrige Verkaufsstände, sinkende Verkaufspreise, fehlendes Eigenkapital. Kostenzuordnung nach **DIN 276** für Soll-Ist.
- Konkrete Quoten (Eigenkapital %, Vorverkauf %) ⚪ in keiner Quelle beziffert; Banken verlangen laut private-banking-magazin
  (07/2026) „deutlich größere“ Eigenkapitalanteile als früher.
- Reporting-Pflichten bei Projektfinanzierungen 🟢 (WKO): laufende Statusberichte zu Bau- und Verwertungsfortschritt,
  Liquiditätsplan mindestens monatlich, Quartalsberichte, Bucheinsichtsrecht.

### 5.3 Bautenstandsbericht
- Wer: unabhängiger Sachverständiger im Auftrag der Bank (bei Bauträger- und größeren Projekten üblich, Honorar wird meist dem
  Bauträger weiterbelastet) oder Bautenstandsbestätigung durch Bauleiter/Architekt (privat) 🟢 (schneidertheissing.de 11/2026).
- Häufigkeit: je Mittelabruf oder monatlich in der aktiven Bauphase 🟢.
- Inhalt 🟢: Projektdaten; Fertigstellungsgrad je Gewerk und gewichtet gesamt; datierte Fotos; Soll-Ist zum Terminplan;
  **Mittelverwendungsnachweis** (ausgezahlt vs. verbaut); Abgleich geprüfter Rechnungen mit dem Bautenstand; Kosten Budget vs.
  Prognose; Risikoliste; Ampel Termin/Kosten/Qualität; Empfehlung „freigeben / mit Auflagen / nicht freigeben“; 4–8 Seiten.
- Vom Bauträger geliefert 🟢: Kostenstand, Vergabestand, Terminplan, Bautagesberichte der letzten vier Wochen, Mängelprotokolle.
- Musterrechnung 🟡 (fiktiv, schneidertheissing): Fertigstellung 54 % gewichtet bei Soll 60 %; Prognose 10,05 Mio. € bei Budget
  9,80 Mio. €; Mittelabruf 1,20 Mio. €, davon 1,05 Mio. € durch Bautenstand gedeckt.

### 5.4 Formate und Wege
- Bericht als PDF (Post/E-Mail), Bankformulare, Upload im Bankportal (ING „IBBR“) 🟢; Banken arbeiten intern oft mit Excel 🟡.
- Bankensoftware importiert Excel-Vorlagen und, im Fall abakusBT, AMADEUS-Dateien sowie CSV-Kontoumsätze 🟢 (Handbuch).
- ⚪ Kein Branchenstandard und keine offene API für Mittelabrufe gefunden. Die Annahme aus den Mac-Notizen („Banken bekommen nur
  Excel/PDF“) ist damit bestätigt, soweit die Quellen reichen.

### 5.5 MaBV (Erwerberseite) – nur Kontext, nicht im Umfang
- Höchstens **7 Teilbeträge** aus 13 Bauabschnitten; 30 % nach Beginn der Erdarbeiten (20 % bei Erbbaurecht), danach Anteile der
  Restsumme: Rohbau 40, Dach 8, Rohinstallation Heizung/Sanitär/Elektro je 3, Fenster 10, Innenputz 6, Estrich 3, Fliesen 4,
  Bezugsfertigkeit 12, Fassade 3, vollständige Fertigstellung 5 % 🟢 (Sparda-Checkliste, Dr. Klein, bauprofessor.de).
- Der Bauträger fasst Abschnitte frei zu Raten zusammen; entfällt eine Leistung, wird ihr Anteil verteilt 🟢.
- Die Bank des Erwerbers zahlt gegen Ratenanforderung und Bautenstandsbestätigung 🟢. AMADEUS erzeugt Ratenpläne aus einer
  Bibliothek, Ratenanforderungen, offene Posten, Mahnungen mit Verzugszinsen 🟢.

### 5.6 Abgleich mit dem Vorschlag „15-Abschnitte-Bankreport“ (Mac-Notizen)
Die Quellen stützen einen Bankreport mit folgenden Teilen (unser Vorschlag, 💭 Reihenfolge nach Lesereihenfolge der Bank):
1. Zusammenfassung mit Ampel (Termin, Kosten, Qualität) und Auswirkung in € · 2. Projekt- und Finanzierungsdaten (Kreditlinie,
Tranchen, Eigenkapital eingesetzt) · 3. Budget, beauftragt, Nachträge, Prognose nach DIN 276 · 4. Vergabestand je Gewerk ·
5. Bautenstand je Gewerk, gewichtet, Vormonat · 6. Mittelverwendung: ausgezahlt vs. verbaut vs. geprüfte Rechnungen ·
7. Liste geprüfter Rechnungen mit Belegen · 8. Nachträge · 9. Terminplan Soll-Ist · 10. Verkaufs-/Vermietungsstand:
*nicht im Umfang*, liefert der Bauträger aus seinem Vertriebssystem; die Plattform bietet höchstens ein Feld für den Anhang · 11. Liquiditätsplan monatlich · 12. Risiken und Mängel ·
13. Bauabzugsteuer- und Nachunternehmer-Nachweise · 14. Fotos mit Datum · 15. Freigabeempfehlung des Baucontrollers und
Anforderung des Abrufbetrags.
Heute enthält unser Excel-Bankreport (`src/modules/reporting/bankReport.ts`) die Blätter Übersicht (Teile 1–2 ohne Ampel),
Kosten nach Gewerk (3), Geprüfte Rechnungen (7), Nachträge (8) und Liquidität (11).

---

## 6. Lückenliste: Was gebraucht wird vs. was gebaut ist

Stand Code: `main` (Phase 1) plus offener PR #1 (Exporte, API v1). ✅ vorhanden · 🟡 teilweise · ⛔ fehlt.

| # | Anforderung | Wer braucht es | Stand | Priorität 💭 |
|---|---|---|---|---|
| 1 | Mittelabruf als Vorgang: Rechnungen auswählen, Bautenstand je Gewerk, Fotos, Eigenkapitalnachweis, Einreichen, Bank-Status | Bauträger, Bank | 🟡 Tabellen da, Anlage ⛔ | **hoch** |
| 2 | Baucontroller-Rolle (extern, je Projekt, Bestätigung/Empfehlung „freigeben / mit Auflagen / nicht“) | Bank | ⛔ | **hoch** |
| 3 | Bankreport-PDF mit den Abschnitten aus 5.6, Belege als Anhang in der Bankansicht | Bank | 🟡 Excel ✅, PDF/Belege ⛔ | **hoch** |
| 4 | Mittelverwendungsnachweis (ausgezahlt vs. verbaut vs. geprüft) | Bank | ⛔ | **hoch** |
| 5 | GAEB DA XML Import X81/X83, Export X83, Import X84, Export X86; Toleranz D/P-Formate | Architekt, Bauträger, Handwerker | ⛔ (Excel ✅) | **hoch** |
| 6 | E-Rechnung empfangen und prüfen (XRechnung UBL/CII, ZUGFeRD), Original unveränderbar archivieren, Vertragsabgleich | Bauträger | ⛔ | **hoch** (Pflicht seit 2025) |
| 7 | XRechnung-Ausgabe | Handwerker | ✅ PR #1 | – |
| 8 | ZUGFeRD-Ausgabe (PDF/A-3) | Handwerker | ⛔ | mittel |
| 9 | DATEV EXTF-Buchungsstapel | Bauträger, Kanzlei | ✅ PR #1 | – |
| 10 | DATEV Rechnungsdatenservice 1.0 (Partnerschaft, 3 Referenzkunden) | Bauträger, Kanzlei | ⛔ | später |
| 11 | Export an Lexware Office / sevdesk für Handwerker | Handwerker | ⛔ | mittel |
| 12 | SEPA pain.001 | Bauträger | ✅ PR #1 | – |
| 13 | camt.053-Import, automatischer Zahlungsabgleich | Bauträger | ⛔ | mittel |
| 14 | Bauabzugsteuer: Prüfung und Sperre im SEPA-Export | Bauträger | ✅ PR #1; Anmeldung ans Finanzamt ⛔ | mittel |
| 15 | Freistellungsprüfung BZSt dokumentiert (Datum, Prüfer, Ergebnis) | Bauträger | 🟡 Bescheinigung am Profil | mittel |
| 16 | Weitere NU-Nachweise mit Ablaufwarnung (Unbedenklichkeit, Mindestlohn, PQ) | Bauträger | ⛔ | mittel |
| 17 | ~~MaBV-Erwerbermodul, Verkaufsstand~~ | – | – | **nicht im Umfang** (Entscheidung 02.12.2026) |
| 18 | Aufmaß je Position (REB/X31), Bautagebuch, datierte Fotos | Bauleitung, Bank | ⛔ | mittel |
| 19 | Terminplan Soll-Ist je Gewerk | Bank | ⛔ | mittel |
| 20 | Finanzierungsdaten: Kreditlinie, Tranchen, Eigenkapital zuerst, Zinsen | Bauträger, Bank | 🟡 Tabellen/Anzeige | mittel |
| 21 | Controlling brutto/netto je Vorsteuerabzug, DIN-276-Prognose | Bauträger | 🟡 netto ✅ | mittel |
| 22 | QES-Anbindung für Schriftform-Dokumente (Kündigung) oder klarer Hinweis | alle | ⛔ | niedrig |
| 23 | Langzeitarchiv (Object Lock), Verfahrensdokumentation GoBD | alle | 🟡 Hash ✅ | mittel vor Produktivbetrieb |
| 24 | 2-Faktor-Anmeldung, ISO 27001/C5-Fahrplan | Bank, Großkunden | ⛔ | mittel |
| 25 | REST-API und Webhooks für ERP | Bauträger | 🟡 API v1 in PR #1, Webhooks ⛔ | mittel |
| 26 | Peppol-Versand/Empfang | alle | ⛔ | später (nicht vorgeschrieben) |

**Empfohlene Reihenfolge** 💭: (1) Mittelabruf + Baucontroller + Bankreport-PDF (Nr. 1–4) – das ist das Alleinstellungsmerkmal
und baut auf vorhandenen Daten auf. (2) E-Rechnung empfangen (6), weil Bauträger Rechnungen auch von Betrieben ohne
Plattformnutzung bekommen. (3) GAEB (5), damit Architekten ihr AVA-LV nicht abtippen. (4) camt.053 und NU-Nachweise.
(5) Aufmaß, Bautagebuch, Terminplan (18, 19) für den Bautenstand.

---

## 7. Offene Rechercheaufgaben
- Gespräch mit 1–2 Kreditsachbearbeitern (Sparkasse/Volksbank) und einem Baucontroller: Welche Formulare, welche Schwellen
  („Rechnungsnachweis ab“), welche Felder würden sie lesend in einer Plattform nutzen?
- abakusBT-Handbuch ab Kapitel 5.8 (Bautenstand, Kontoumsätze, Kaufverträge) und Importformate lesen; Foconis-GDix ansehen.
- DATEV-Schnittstellenvorgaben (developer.datev.de, JavaScript-Seite, per Browser) für Rechnungsdatenservice 1.0.
- gaeb.de direkt: X31/X89 im Detail, Zertifizierungskosten BVBS.
- Marktanteile AVA/Handwerkersoftware (Branchenstudien, z. B. ZDH-Digitalisierungsbarometer).
- Stand der Reform § 650h BGB (Textform) im aktuellen Gesetzestext prüfen.

## Quellen (Auswahl, abgerufen 02.12.2026)
- Bank: https://schneidertheissing.de/ratgeber/bautenstandsbericht-bank · https://schneidertheissing.de/projektcontrolling-banken ·
  https://www.der-bank-blog.de/bautraegerfinanzierung-risiken-frueh-erkennen/firmenkunden/37739369/ ·
  https://www.wko.at/ooe/information-consulting/immobilien-vermoegenstreuhaender/grundlagen-und-beurteilung-immobilienprojektfinanzierung.pdf ·
  https://www.highq.de/fileadmin/Dokumente/abakusBT/abakusbt_handbuch.pdf · https://www.softguide.de/programm/abakusbt-kreditmanagement-fuer-bautraegerkredite ·
  https://www.ing.de/dokumente/partner/auszahlung/ · https://www.drklein.de/finanzlexikon/auszahlungsvoraussetzungen.html ·
  https://www.sparda-west.de/internetauftritt/downloads/pdf/baufinanzierung/bautraeger-checkliste.pdf ·
  https://www.bauprofessor.de/abschlagszahlungen-bautraegervertrag/ ·
  https://www.private-banking-magazin.de/immobilien-zwischen-risikodisziplin-und-renditedruck-projektentwicklung/
- Software: https://www.ki-syndikat.de/ava-software-vergleich/ · https://www.baulinks.de/architektursoftware/bausoftware-markt.php ·
  https://www.handwerksblatt.de/themen-specials/digitales-handwerk/handwerkersoftware-fuenf-loesungen-im-kurzportraet ·
  https://trusted.de/hero-kosten · https://www.lexware.de/support/faq/faq-beitrag/000012139/ ·
  https://www.baulinks.de/bkd_file/datex-software/DATEX_AMA_Broschuere_20261103.pdf ·
  https://www.softguide.de/programm/amadeus-kaufmaennisches-projektmanagement-fuer-bautraeger
- Formate/Recht: https://www.streit-software.de/wissen/gaeb-datei · https://www.bauprofessor.de/gaeb-datenaustausch/ ·
  https://help.lexware.de/de-form/articles/548395-datev-rechnungsdatenservice-datev-buchungsdatenservice-ausfuhrlich-erklart ·
  https://www.candis.io/blog/datev-schnittstelle ·
  https://www.datev.de/web/de/berufsgruppenuebergreifend/ueber-datev/portfolio/oekosystem/partnering/datev-marktplatz/faq-fuer-softwarehersteller ·
  https://www.finanzamt.nrw.de/steuerinfos/unternehmen/bauabzugsteuer · https://www.bauprofessor.de/freistellungsbescheinigung/ ·
  https://www.grantthornton.de/themen/2026/gobd-compliance-und-e-rechnung-anforderungen-pflichten-und-umsetzung-im-b2b-bereich/ ·
  https://aws.amazon.com/de/blogs/germany/leitfaden-zur-gobd-compliance-auf-aws/ ·
  https://e-rechnung-bund.de/en/faq_category/data-transmission-via-the-peppol-network/ ·
  https://www.haufe.de/id/kommentar/pruettingwegenweinreich-bgb-kommentar-bgb-650h-bgb-schriftform-der-kuendigung-HI16993457.html ·
  https://www.haufe.de/id/beitrag/10-privates-baurecht-2-formerfordernisse-und-widerrufsbelehrung-HI17043006.html ·
  https://www.ihk.de/rhein-neckar/recht/datenschutz-itrecht-internetrecht/it-sicherheit/vertragsschluss-im-digitalen-raum-6778488
