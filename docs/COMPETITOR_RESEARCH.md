# Wettbewerbsanalyse

Stand: 02.12.2026 (2. Runde ergänzt: Abschnitte 6–8) · Methode: Abruf öffentlich zugänglicher Websites, Hilfecenter und Produktseiten; interaktiver Durchlauf der MyHammer-Auftragsstrecke im Browser **ohne Absenden** (Abbruch vor Eingabe der E-Mail). Keine Testaufträge veröffentlicht, keine Zugangsbeschränkungen umgangen, keine Formulare abgeschickt.

**Legende**
- 🟢 **Beobachtet**: auf der genannten Quelle selbst gesehen.
- 🟡 **Selbstangabe**: Marketingaussage/Kennzahl des Anbieters, nicht unabhängig geprüft.
- ⚪ **Nicht zugänglich / nicht geprüft**: transparent als Lücke dokumentiert.
- 💭 **Eigene Annahme / Schlussfolgerung**: Bewertung durch uns, keine Beobachtung.

---

## 1. Zusammenfassung

| Anbieter | Kategorie | Kernstärke | Wichtigste Lücke für unseren Markt |
|---|---|---|---|
| MyHammer | B2C-Handwerkermarktplatz | Extrem niedrige Einstiegshürde in der Auftragserstellung | Keine LV-Tiefe, keine Abwicklung nach dem Kontakt |
| Cosuno | B2B-Ausschreibung/Vergabe (DACH) | LV/GAEB, Bieternetzwerk, Preisspiegel | Keine Einsteiger-Auftragserstellung, keine Rechnungs-/Finanzschicht für Handwerker |
| Procore | Construction-OS (US-Fokus) | Durchgängige Kette Bid → Commitment → Change → Invoice | Komplex, teuer, US-Begriffe, kein deutsches AVA/GAEB |
| BuildingConnected | Bid Management (Autodesk) | Bid Board für Subs, Einladung per E-Mail, Empfehlungen | Account-Pflicht (Autodesk ID), US-Markt |
| PlanHub | Offener Bid-Marktplatz (US) | „No invitation needed“: Subs finden Projekte selbst | Keine Ausführung/Abrechnung |
| Alasco | Projekt-Finanzcontrolling | Budget/Forecast, Rechnungsworkflows, Finanzierung | Keine Vergabe, keine Handwerkerseite |
| HERO / openHandwerk / sevdesk | Handwerker-/Rechnungssoftware | Tägliche Nutzung, Angebot → Rechnung | Kein Marktplatz, keine Auftraggeber-Sicht |

💭 **Kernerkenntnis:** Kein beobachteter Anbieter verbindet (a) eine Consumer-einfache Auftragserstellung, (b) professionelle LV-/GAEB-Tiefe, (c) Abrechnungssoftware, die Handwerker täglich nutzen, und (d) Controlling/Bankreporting für Auftraggeber und Finanzierer. Genau diese Verbindung erzeugt den Netzwerkeffekt aus Alex' Skizze: Handwerker bleiben wegen der Rechnungssoftware, Auftraggeber wegen Controlling und Bankreporting, und jede Ausschreibung bringt neue Teilnehmer auf die Plattform.

---

## 2. Primäre Wettbewerber

### 2.1 MyHammer

**Quellen:** https://www.my-hammer.de · https://www.my-hammer.de/finde-einen-service · https://www.my-hammer.de/auftrag-einstellen/aufbau-trockenbauwaenden-verkleidungen (interaktiv durchlaufen am 02.12.2026)

**Beobachtete Startseite** 🟢
- Headline auf Privatkunden ausgerichtet („zuverlässigen Handwerker … in Ihrem Zuhause“), zweiter CTA „Als Handwerker anmelden“.
- Drei-Schritte-Erklärung: Auftrag erstellen → Handwerker antworten (Versprechen: in der Regel innerhalb von 24 h) → auswählen und kontaktieren.
- Kategoriekacheln (saisonal und „Immer gefragt“), je Kategorie Link auf Preisinformationen und Anbieterliste.
- Vertrauenssignale: Anzahl Handwerker, Aufträge, Bewertungen (🟡 Selbstangaben, z. B. „Mehr als 96.549 registrierte Handwerker“, „Mehr als 1.233.668 unabhängige Bewertungen“ auf der Einstiegsseite).

**Beobachtete Auftragsstrecke (Trockenbau)** 🟢
1. Einstieg „Um welchen Auftrag handelt es sich?“ mit **Freitextsuche und Autovervollständigung**. Eingabe „Trockenbau“ schlägt konkrete *Leistungen* vor (nicht Gewerke): „Aufbau von Trockenbauwänden und -verkleidungen“, „Innenausbau und Sanierung“, „Abhängen von Decken“, „Verkleidung von Decken und Wänden“, „Schallschutz und Schalldämmung“, „Verputzen von Decken und Innenwänden“.
2. Danach eigene URL je Leistung (`/auftrag-einstellen/<leistung>`), Fortschrittsbalken in Prozent (8 % → 88 %).
3. Fragen, jeweils **eine pro Bildschirm**, kumulativ unter „Schritt N“ angezeigt:
   - Postleitzahl (Pflicht; Ort wird automatisch ergänzt)
   - Anzahl der einzuziehenden Wände (optional)
   - Anzahl der Decken (optional)
   - „Was soll erledigt werden?“ – **Mehrfachauswahl als Bildkacheln** (Wand/Decke einziehen, verkleiden, verspachteln, Sonstiges); Pflichtfeld mit Inline-Fehler „Bitte beantworten Sie diese Frage“; „Sonstiges“ öffnet ein Pflicht-Freitextfeld.
   - Breite der Wände/Decken in cm (optional)
   - Raumhöhe in cm (optional)
   - Weitere Nacharbeiten (optional: keine, Malerarbeiten, Isolierung, Tapete, Sonstiges) – **Cross-Selling in angrenzende Gewerke**
   - Zeitpunkt (optional: dringend, nach Rücksprache, innerhalb 2 Wochen, 1 Monat, weniger Monate)
   - Fotos oder Baupläne (optional, „Ja / Nein, vielleicht später“)
   - Weitere Angaben, Freitext (optional)
   - Erst dann: E-Mail-Eingabe mit Hinweis, dass Kontaktdaten erst nach eigener Kontaktaufnahme sichtbar sind. **Registrierung kommt zuletzt.**
4. Durchgehend „Zurück“ und „Weiter“, Seitenleiste mit Vertrauensargumenten („kostenlos und ohne Verpflichtungen“).

**Stärken** 💭
- Sehr niedrige kognitive Last: eine Frage pro Screen, fast alles optional, Registrierung am Ende (Sunk-Cost-Effekt).
- Leistungsbasierte Suche statt Fachbegriff-Katalog: Laien finden ihr Anliegen.
- Bildkacheln für Auswahlfragen, Mengen als einfache Zahlen.

**Schwächen** 💭
- Ergebnis ist eine unstrukturierte Anfrage, kein LV: keine Positionen, keine Einheiten (m² statt „Anzahl Wände“), keine Qualitätsstufen (Q1–Q4), kein Brand-/Schallschutz.
- Keine Mehrgewerke-Projekte, keine Dokumentenstruktur, keine Fristen, keine Vertragsbedingungen.
- Beziehung endet nach Kontaktvermittlung; keine Abwicklung, Rechnung, Zahlung.

**Übernehmbare Prinzipien**
- Freitextsuche mit Leistungsvorschlägen als Einstieg in die Gewerkeauswahl.
- Eine Frage pro Screen (mobil), große Kacheln, Fortschritt in Prozent, „optional“ klar kennzeichnen.
- Registrierung erst beim Veröffentlichen, Entwurf vorher anonym/lokal speicherbar.
- Angrenzende Gewerke vorschlagen („Soll danach auch gestrichen werden?“).

**Verbesserungspotenzial für uns** 💭
- Antworten in **strukturierte LV-Positionen mit Einheit und Menge** übersetzen (z. B. Wandfläche = Länge × Höhe in m²).
- „Noch nicht bekannt“ als explizite Antwort statt stillem Überspringen, damit der Vollständigkeitsindikator ehrlich ist.
- Profi-Modus: dieselben Daten als Tabelle/LV bearbeitbar.

⚪ Nicht geprüft: Preismodell für Handwerker (Kontaktgebühr/Abo), Handwerkerprofil-Innenansicht, Matching-Mechanik, Nachrichtenfunktion nach Kontakt. Wir haben keinen Account angelegt.

---

### 2.2 Cosuno

**Quellen:** https://www.cosuno.com (→ /de), https://www.cosuno.com/web/de, https://help.cosuno.com/de/, Collections „Ausschreibung & Vergabe“, „Leistungsverzeichnis“, „Nachunternehmer & Cosuno Netzwerk“, „Für Handwerker“; Artikel „Excel Leistungsverzeichnisse“, „Auftragsvergabe an einen Bieter“, „Ein Angebot abgeben“, „GAEB-Datei herunterladen“.

**Beobachtet** 🟢
- Funktionsversprechen: KI-gestützte LV-Erstellung und -Analyse, zentraler Angebotsversand, digitale Angebotsabgabe, automatischer Preisspiegel, digitale Vergabe und Absage; Vergleich mit historischen Projekten.
- **LV-Import:** GAEB, ÖNORM oder Excel (XLSX); GAEB/ÖNORM empfohlen. Excel-Import mit Auswahl von Tabellenblatt und Startzeile, **Spaltenzuordnung** und Definition von Positionstypen. Nicht unterstützt: u. a. Tabellen/Grafiken in Texten, bestimmte GAEB-Positionstypen (Zuschlags-, Ausführungs-, Wiederholungsbeschreibungen). Excel-Vorlage wird bereitgestellt.
- **Angebotsabgabe durch Bieter:** drei Wege – GAEB/ÖNORM/XLSX importieren, LV direkt online bepreisen oder PDF hochladen (Summe dann manuell). Skonto, Nachlass, MwSt., Dokumente, Anmerkungen; Eingangsbestätigung per E-Mail. Bieter kann LV als GAEB X83 exportieren.
- **Einladung:** Bieterliste, Einladungs-E-Mail mit Button zum Einsehen der Dokumente und zur Angebotsabgabe; zusätzlich Marktplatz-Ausschreibungen.
- **Vergabe:** Status „Auftrag vergeben“, Wahl pauschal oder Einheitspreis, Skonto/Nachlass erfassen; **automatische Absagen** an übrige Bieter; Bieter sieht „Vergabeabsicht“ (nicht bindend), Vertrag erst bei Status „Beauftragt“; nach Vergabe keine Angebotsabgabe mehr; Dokumente bleiben nur für den Zuschlagsempfänger sichtbar.
- Integrationen (🟡): SAP, RIB iTWO, Nevaris Build, BRZ. BVBS-Siegel AVA 3.3 / Bauausführung 3.3.
- Netzwerk (🟡, uneinheitlich): 250.000 bzw. „280.000+“ Nachunternehmer; „4.000+“ Ausschreibungen/Monat.

**Stärken** 💭 Professionelle AVA-Tiefe, GAEB, Preisspiegel, saubere Trennung „Vergabeabsicht“ vs. „Beauftragt“, niedrige Hürde für Bieter (Link aus E-Mail).
**Schwächen** 💭 Ausgerichtet auf Profi-Einkäufer; kein geführter Laien-Wizard; nach der Vergabe kein Rechnungs- und Zahlungsprozess für Handwerker; kein Bankreporting.
**Übernehmbar:** Excel-Import mit Spaltenmapping; drei Angebotswege; Statusmodell Vergabeabsicht → Beauftragt; automatische Absagen; GAEB X83/X84 als Austauschformat.
⚪ Nicht geprüft: Ob Bieter ein Konto brauchen, Preisspiegel-Details, Preise/Tarife (nur Demo-Formulare).

---

### 2.3 Procore

**Quellen:** https://www.procore.com, /pricing, /cost-management/general-contractors, /invoice-management, /project-financials; https://support.procore.com Bidding-Tutorials „Create a Bid Package (Enhanced Experience)“, „Invite Bidders“, „Level Bids for a Bid Form“.

**Beobachtet** 🟢
- **Bid Package:** Pflichtfelder Name, Bidding Contact, Abgabefrist; optional Nummer, Status, RFI-Frist, geplantes Vergabedatum, Pre-Bid-Meeting, Begehung. Einstellungen: flexible Frist, nur Offline-Gebote, Erinnerungs-E-Mails, **Blind Bidding**, NDA-Pflicht, öffentliche Auffindbarkeit im Netzwerk.
- **Bid Form** muss vor dem Einladen angelegt werden (strukturierte Abfrage statt Freitext).
- **Einladung** auf Firmenebene; alle Nutzer der Firma erhalten Zugriff.
- **Leveling:** Sortierung nach Betrag, Alternativen ein/aus, Include/Exclude, Notizen, private Positionen, Aktivitätsprotokoll, Export; **gelevelte Gebote lassen sich in Subcontract/PO umwandeln.**
- Invoicing (🟡 Produktseite): Subcontractor- und Owner-Invoicing; Owner-Rechnung aus genehmigten Sub-Rechnungen vorbefüllt; konfigurierbare Freigabe-Workflows mit Schwellwerten.
- Budget/Forecast (🟡): Echtzeit-Budget, zeitlich verteilte Kostenprognose, Sync mit Buchhaltung.
- Pricing (🟢): Jahresvertrag, unbegrenzte Nutzer und Daten, kein öffentlicher Preis.

**Übernehmbar:** Durchgängige Objektkette (Gebot → Vertrag → Nachtrag → Rechnung), Blind Bidding, Umwandlung Angebot → Vertrag, Rechnungsentwurf aus Vertragsdaten, „unbegrenzte Nutzer“ (kein Seat-Pricing schafft Netzwerkeffekt).
**Schwächen** 💭 Komplexität, US-Terminologie, keine GAEB/DIN-276-Logik, kein Marktplatz für Endkunden.
⚪ Nicht geprüft: Support-Artikel zu Commitments, Change Orders, Retainage/Requisitions (Sitemap nicht abrufbar). Ob Bieter einen Account brauchen, wurde nur als FAQ-Titel gesehen.

---

### 2.4 BuildingConnected (Autodesk)

**Quellen:** https://support.buildingconnected.com/hc/en-us; Artikel „How to submit bids through BuildingConnected“, „How to add bidders to bid packages“, „How users can create accounts in BuildingConnected“.

**Beobachtet** 🟢
- Zwei Produkte: **BuildingConnected Pro** (GC, Bid Management) und **Bid Board** (Subunternehmer); dazu **TradeTapp** (Präqualifikation/Risiko).
- **Bieter hinzufügen:** über Suche mit Empfehlungsengine, Import aus früheren Projekten/Vorlagen (mit Bulk-Ausschluss von „Not Bidding“), **per E-Mail** (Liste aus Excel einfügbar). Eingeladene sehen die Chance in ihrem Bid Board.
- **Angebotsabgabe:** Sub markiert „Bidding“, füllt Bid Form aus, hängt Angebot an, „Preview & send“, Pflichtfelder rot markiert, Status wechselt auf „Submitted“. Mit Bid Board Pro: Follow-up-Datum und private Notizen.
- **Account:** Pflicht über Autodesk ID (inkl. 2FA), danach Firmen- und Bürozuordnung.

**Übernehmbar:** Bid Board als Pipeline-Ansicht für Handwerker (Eingeladen → Bietet → Abgegeben → Gewonnen/Verloren), Import von Bieterlisten aus Vorprojekten, Einladung per E-Mail-Liste, Präqualifikation als eigenes Modul.
**Verbesserung** 💭 Account-Hürde senken: Angebotsentwurf per Magic Link ohne Passwort, Konto erst beim verbindlichen Absenden.
⚪ Nicht geprüft: Leveling-Details, Empfehlungsalgorithmus, Preise.

---

### 2.5 PlanHub

**Quellen:** https://planhub.com (gelesen). https://knowledgebase.planhub.com war per Abruf nicht erreichbar ⚪.

**Beobachtet** 🟢/🟡
- Offener Marktplatz für GCs, Subs, Lieferanten; GCs posten kostenlos; ITBs mit automatischem Matching, Bid-Coverage-Tracking.
- Subs finden Projekte über **Project Finder** („No invitation needed.“), Keyword-Suche, Matching, Projekte nach Bundesstaat und Gewerk, gespeicherte Suchen und Benachrichtigungen, Bid Board „My Bids“.
- Freemium für Subs („free-forever Basic“), Registrierung schaltet erweiterte Filter, Benachrichtigungen und Pläne frei.
- Dokumenten-Hub mit Viewer, Annotation und KI-Fragen zu Plänen mit Quellverweis.

**Übernehmbar:** Öffentlicher Marktplatz mit SEO-Seiten je Gewerk/Region, Freemium mit Registrierungs-Gate für Details und Alerts, KI-Antworten **mit Quellenangabe** in Plänen.
⚪ Nicht geprüft: Radiusfilter, Projektdetailseite, Sub-Tarife.

---

### 2.6 Alasco

**Quellen:** https://www.alasco.com, /product/financial-management, /pricing/financial-management, /integrations

**Beobachtet** 🟢/🟡
- Positionierung: KI-gestütztes Finanzmanagement für Immobilienprojekte; ISO 27001, EU-Hosting (🟡).
- Budget mit Echtzeit-Tracking, Budget vs. Ist, Forecast, Cash-Outflow- und Liquiditätsplanung.
- Rechnungen: KI-Extraktion, automatische Formalprüfung, konfigurierbare Freigabe-Workflows.
- Investor-/Lender-Reporting; Finanzierungsmodul mit Tranchen, Auszahlungen, Zinsberechnung (Paket Pro). Begriff „Mittelabruf“ nicht gefunden.
- Integrationen: SAP, DATEV, Addison, Diamant, sevDesk, DocuWare, Power BI u. a.; Public API.
- Pricing: Pakete Essential/Advanced/Pro, **Abrechnung nach Rechnungsvolumen**, keine öffentlichen Preise.

**Übernehmbar:** Kostenprognose-Logik (Budget → Beauftragt → Nachträge → Prognose), Freigabe-Workflows, Finanzierungs-Tranchen, DATEV als Pflichtintegration.
**Lücke** 💭 Keine Vergabe, kein Handwerkernetzwerk; Daten kommen per Rechnungseingang statt aus einem gemeinsamen Vertrag.
⚪ DIN 276 auf gelesenen Seiten nicht erwähnt (nicht ausgeschlossen).

---

## 3. Weitere Anbieter (Kurzprofile)

| Anbieter | Quelle | Beobachtete Kernaussagen 🟢/🟡 | Relevantes Prinzip |
|---|---|---|---|
| Check24 Profis | Drittquellen, siehe 6.1 | Gebühr je Anfrage oder bei Vertragsabschluss, Angaben widersprüchlich 🟡 | – |
| Thumbtack | https://www.thumbtack.com | Bedarf in Freitext beschreiben; keine Anrufe, bevor der Kunde schreibt; Garantie; Bewertungen | Kontrolle über Kontaktaufnahme beim Auftraggeber |
| Houzz Pro | https://pro.houzz.com/pro | Takeoffs, Bid Management, Estimates, Change Orders, Subcontractor Dashboard; Menü nach Projektphase | Navigation entlang des Projektlebenszyklus |
| PlanRadar | https://www.planradar.com/de/ | Doku, Mängel, Aufgaben; kostenloser Zugang für Auftragnehmer | Externe Beteiligte kostenlos einbinden |
| Capmo | https://www.capmo.com | Bauleitung, KI-Nachtragsprüfung, Mängel per Sprache | KI für Nachtragsprüfung |
| HERO | https://hero-software.de | „Betriebssystem fürs Handwerk“, Angebot → Rechnung, KI-Befehle mit „Du prüfst und gibst frei“ | Human-in-the-loop für KI |
| openHandwerk | https://www.openhandwerk.de | Projekt-, Dokument-, Finanzmanagement, Mahnwesen, kostenloses Kundendatencenter | Mitarbeiter-App, Kundenfreigaben |
| sevdesk | https://www.sevdesk.de | Rechnung in unter 2 Min., Belegerfassung per KI, Zahlungsabgleich, Gratis-Tarif | Geschwindigkeit der Rechnungserstellung als Versprechen |
| BuildingConnected TradeTapp | siehe 2.4 | Präqualifikation | Qualifikation als Modul |
| RIB, AVAPLAN, Bauzero, Lexware Office, TaskRabbit, Bark, Stripe, Linear, Airbnb, Notion | ⚪ In dieser Runde nicht abgerufen | – | Designreferenzen (Stripe, Linear, Notion) fließen ins Designsystem ein, ohne Inhalte zu übernehmen |

---

## 4. Ableitungen für unsere Auftragserstellung

1. **Ein Einstieg, drei Tiefen.** Freitextsuche („Was möchten Sie umsetzen?“) führt in den geführten Wizard (A). Ein Schalter „Profi-Modus“ zeigt dieselben Daten als LV (B). Der KI-Einstieg (C) erzeugt aus Freitext/Unterlagen einen Entwurf, der in denselben Wizard mündet. Alle drei schreiben in dasselbe Datenmodell.
2. **Fragen erzeugen Positionen.** Jede Frage im Katalog kann Regeln besitzen, die LV-Positionen mit Menge und Einheit erzeugen (z. B. Trockenbau: Wandlänge × Raumhöhe → m² Ständerwand). Damit wird aus der MyHammer-Einfachheit ein Cosuno-taugliches LV.
3. **Ehrliche Datenqualität.** Jeder Wert trägt eine Herkunft: *bestätigt*, *geschätzt*, *aus Dokument extrahiert*, *KI-Vorschlag*, *noch nicht bekannt*. Der Vollständigkeitsindikator zählt nur bestätigte Pflichtangaben.
4. **Registrierung spät.** Entwurf ab dem ersten Klick automatisch gespeichert; Pflicht-Login erst beim Veröffentlichen.
5. **Bieter ohne Hürde.** Einladung per Link; Angebot kann ohne Passwort vorbereitet werden; Konto beim verbindlichen Absenden (Muster BuildingConnected/Cosuno, Hürde gesenkt).
6. **Statusmodell nach Cosuno:** Entwurf → Veröffentlicht → Angebotsphase beendet → Vergabeabsicht → Beauftragt; automatische Absagen.
7. **Durchgängige Objektkette nach Procore:** LV-Position → Angebotsposition → Vertragsposition → Nachtrag → Aufmaß → Rechnungsposition → Controlling. Niemand tippt Zahlen doppelt.
8. **Bindung durch Software, nicht durch Provision.** Rechnungssoftware für Handwerker (HERO/sevdesk-Niveau) und Controlling/Bankreport für Auftraggeber (Alasco-Niveau) sind der Grund, nach der Vermittlung zu bleiben.

## 5. Offene Rechercheaufgaben (Stand 1. Runde, siehe 8 für den aktuellen Stand)
- MyHammer: Handwerker-Preismodell und Profil-Innenansicht (Account nötig).
- Cosuno: Bieter-Account-Pflicht, Preisspiegel-UI (Demo nötig).
- Procore: v2.support.procore.com für Commitments, Change Orders, Retainage.
- PlanHub Knowledge Base über Browser erneut versuchen.
- RIB/AVAPLAN (GAEB-Referenzimplementierungen), Bauzero, Check24 Profis.

---

## 6. Zweite Runde: Geschäftsmodelle und Preise

Quellen am 02.12.2026 gelesen. Technische Anforderungen, Software der beiden Seiten und Bankreporting stehen in
[REQUIREMENTS_INTEGRATIONS.md](REQUIREMENTS_INTEGRATIONS.md).

### 6.1 Handwerkerportale (B2C-Vermittlung)
**Quellen:** https://www.streit-software.de/wissen/handwerk-auftraege-finden (Preisstand 01/2026) ·
https://www.clean-invoice.com/wissen/allgemein/handwerker-portal-vergleich (03/2026) ·
https://www.clean-invoice.com/wissen/allgemein/handwerker-vermittlung-vorteile (03/2026) ·
https://www.my-hammer.de/assets/de_DE/My-Hammer-Sponsored-Placement-Terms-02-2026.pdf ·
https://www.verbraucherzentrale.de/node/31533 (07/2026). Beide Vergleichsseiten stammen von Softwareanbietern 🟡.

| Portal | Modell für Handwerker | Preisangaben (widersprüchlich, nur Orientierung) |
|---|---|---|
| MyHammer | Registrierung kostenlos, Gebühr erst, wenn der Kunde seine Kontaktdaten freigibt; zusätzlich Abo und bezahlte Platzierung | 1–39 € je Kontakt + Abo ab 25 €/Monat (Clean Invoice) bzw. 80–250 €/Monat (anderer Artikel desselben Anbieters) 🟡 |
| Check24 Profis / Handwerk | Gebühr je Anfrage oder erst bei Vertragsabschluss | 50–120 € je Anfrage bzw. 10–15 % Provision bzw. „variabel“ 🟡 |
| Aroundhome | Pay-per-Lead oder Provision | 5–10 % bzw. 200–500 €/Monat 🟡 |
| Blauarbeit | Abo | 20–150 €/Monat; STREIT: 99 €/Monat 🟡 |
| Kleinanzeigen, Handwerkconnected, Dienstleistungen24 | kostenlos bis ca. 9 €/Monat | 🟡 |

**MyHammer gesponserte Platzierung** 🟢 (eigener Vertragsnachtrag 02/2026): eine Platzierung je Leistung und Gebiet, über der
zufällig rotierenden Standardsortierung; ausdrücklich **keine Garantie** für Anfragen oder Aufträge; Preis wird erst bei
Buchung angezeigt; monatlich verlängert, Handwerker kündigt mit 3 Tagen Frist.

**Verbraucherzentrale** 🟢: Bei Vermittlungsportalen entsteht der Vertrag zwischen Kunde und Handwerker, nicht mit dem Portal;
kein Auswahlzwang; „ein Gewerbeschein alleine“ belegt keine Qualifikation; Bewertungen nur Orientierung; Kostenfallen durch
bezahlte Hervorhebung und aufgeschlagene Provisionen.

💭 **Folge für uns:** Lead-Gebühren ohne Auftragsgarantie sind der größte Ärger der Handwerker. Unser Modell sollte Bieten
kostenlos lassen (wie Cosuno Basic) und Geld über Software verdienen (Rechnung, Controlling, Bankreport), nicht über Kontakte.
Verifizierung (Handwerksrolle, Freistellungsbescheinigung) sichtbar machen, weil Portale hier schwach sind.

### 6.2 B2B-Vergabe und Bauausführung
| Anbieter | Beobachtet 🟢 | Preis |
|---|---|---|
| **Cosuno** (Bieterseite, AGB Stand 10/2026) | Bieten auf Einladung, GAEB-Angebot mit Datei-Import, Zertifikatsverwaltung, Nachrichten im kostenlosen Basic-Paket; Premium: Marktplatz mit unbegrenzten Angeboten, höhere Sichtbarkeit; nur Unternehmer (§ 14 BGB); Ausschreibungen grundsätzlich öffentlich einsehbar; Cosuno darf Angebotsinhalte inkl. Preise per KI auswerten und aggregiert nutzen; nicht Vertragspartei | Basic kostenlos; Premium monatlich, 1 Jahr fest, 3 Monate Kündigung, Betrag nicht öffentlich. Plancraft-Nutzer 10 % Rabatt |
| **Cosuno** (Auftraggeberseite) | Kostenplanung nach DIN 276 und BIM, LV, Preisspiegel, NU-Netzwerk mit Bonitätsauskunft, Vertrag mit Online-Unterschrift, Rechnungsprüfung, Nachträge mit Freigabe | nach Angebot |
| **Capmo** | Bauleitung, Mängel offline, Nachtrags-Kanban mit konfigurierbaren Schritten | volumenbasiert nach Bau-/Honorarvolumen, unbegrenzte Nutzer, Einstieg „mittlerer vierstelliger Bereich“, NU kostenlos |
| **PlanRadar** (Seite 11/2026) | Doku, Mängel, Freigabe-Workflows für Nachträge (Pro), Open API, 200+ Integrationen 🟡 | 32 / 107 / 159 USD je Nutzer/Monat, Nachunternehmer kostenlos, 4 % „Innovationsgebühr“ ab Jahr 2 |
| **Alasco** | Finanzierungsmodul (nur Pro): Eigen-, Fremd-, Mezzaninkapital, Tranchen, Tilgung, Zinsen in der Cashflow-Prognose, Über-/Unterfinanzierung; camt.053-Import zum Zahlungsabgleich (Beta, keine Teilzahlungen) | nach Rechnungsvolumen |

💭 Muster: Alle B2B-Werkzeuge lassen Nachunternehmer kostenlos zu und berechnen den Auftraggeber nach Volumen, nicht nach
Nutzern. Das stützt unser Modell „Handwerker kostenlos bieten, Auftraggeber zahlt“.

### 6.3 Bauträger-Software und Bank-Software
| Produkt | Beobachtet 🟢 | Bedeutung für uns 💭 |
|---|---|---|
| **DATEX AMADEUS X** (Broschüre 11/2026, softguide 08/2026) | Projekte/Einheiten, Kaufverträge nach MaBV, Ratenpläne, Ratenanforderung, offene Posten, Mahnung mit Verzugszinsen, Sonderwünsche; Gewerkeplan Plan/Ist/Trend, Handwerkerverträge mit Nachträgen, Abschlags-/Schlussrechnungen, Skonto, Einbehalte, § 13b, Bauabzugsteuer; 350+ Auswertungen, „bankenfreundliche“ Liquiditätsübersicht, Projektbankkonten; DATEV-zertifizierte FiBu-Schnittstelle. Windows/On-Premises, optional gehostet, **nicht webbasiert**. GAEB und XRechnung nicht genannt. Ab 3.050 € je Arbeitsplatz 🟡 | Der eigentliche Funktions-Wettbewerber für Bauträger. Keine Vergabe, kein Handwerkernetzwerk, keine Bank-Online-Sicht. |
| **abakusBT** (Bank-Software für Bauträgerkredite; ca. 40 Installationen, ab 17.798 € 🟡) | Bank erfasst je Objekt Kalkulation, Werkverträge, Kreditbeschluss (Verkaufsauflage %, „Rechnungsnachweis ab“ Betrag, Auflagen), Einheiten, Kaufverträge, Kontoumsätze, Sicherheiten; warnt, solange Eigenkapital nicht eingezahlt ist; Vier-Augen; **Import von AMADEUS-Dateien und Excel-Vorlagen**, CSV-Kontoumsätze | Banken tippen Bauträgerdaten ab oder importieren Excel. Eine strukturierte Lieferung aus unserer Plattform (Excel-Vorlage passend zur Bank-Software, später API) spart beiden Seiten Arbeit. |
| **Foconis-GDix** (der-bank-blog 12/2026, Werbung) | Bank-Controlling mit DIN-276-Zuordnung, Frühwarnindikatoren, Kontoumsätze aus agree21 | Banken digitalisieren intern; Plattformdaten nach DIN 276 sind anschlussfähig. |

### 6.4 Prüfung der Mac-Notizen
| Aussage | Ergebnis |
|---|---|
| Kein Cloud-Werkzeug verbindet Vergabe, NU-Rechnungen und MaBV-Erwerberraten; nur AMADEUS (Desktop) | 🟢 bestätigt, soweit gesucht: AMADEUS deckt Kosten + NU-Rechnungen + MaBV ab, ist aber nicht webbasiert und ohne Vergabe; Cosuno, Alasco, Capmo, PlanRadar decken jeweils nur Teile ab. |
| Wichtigste fehlende Technik: GAEB, E-Rechnung empfangen/prüfen, camt.053 | 🟢 bestätigt (Lexware/HERO/Cosuno setzen GAEB voraus, E-Rechnungsempfang Pflicht seit 2025, Alasco nutzt camt.053). |
| Banken bekommen nur Excel/PDF, keine API/kein Standard | 🟢 bestätigt im Rahmen der Quellen (abakusBT: Excel/AMADEUS-Import; ING: Upload im Portal; kein Standard gefunden). |
| 15-Abschnitte-Bankreport und Zugang je Projekt für Bank/Baucontroller | 🟢 inhaltlich gestützt durch Bautenstandsbericht-Inhalte (schneidertheissing) und abakusBT-Datenfelder; Gliederung in REQUIREMENTS_INTEGRATIONS.md 5.6. Bankzugang je Projekt ist gebaut, Baucontroller-Rolle fehlt. |

## 7. Aktualisierte Kernerkenntnis 💭
Die Lücke ist enger und klarer als in der ersten Runde: **Für Bauträger gibt es keine webbasierte Lösung, die Vergabe,
Nachunternehmer-Abrechnung, Baukosten-Controlling und Bank-Mittelabruf auf einer Datenbasis verbindet.** (Vertrieb und
MaBV-Erwerberraten sind nach Entscheidung vom 02.12.2026 bewusst nicht Teil der Plattform.) Die Bank ist dabei der
Hebel: Sie verlangt Kostenstand, geprüfte Rechnungen und Bautenstand (den Verkaufsstand liefert der Bauträger separat), bekommt sie heute als PDF/Excel und
tippt sie in eigene Software ab. Wenn die Plattform diese Daten strukturiert und prüfbar liefert, hat der Bauträger einen
Grund, alle Gewerke über die Plattform abzuwickeln, und die Handwerker kommen über die Ausschreibungen dazu.

## 8. Offene Rechercheaufgaben (aktuell)
- MyHammer-AGB (Abruf fehlgeschlagen), Instapro/Werkspot, Aroundhome direkt prüfen.
- Cosuno-Premiumpreis und Preisspiegel-Oberfläche (Demo nötig).
- Procore Commitments/Change Orders/Retainage (v2.support.procore.com).
- PlanHub-Wissensdatenbank per Browser.
- Gespräche mit Bank und Baucontroller, siehe REQUIREMENTS_INTEGRATIONS.md Abschnitt 7.
