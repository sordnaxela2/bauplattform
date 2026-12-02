# User Journeys

Alle Journeys sind mit den Demo-Zugängen (Passwort `demo1234`) durchspielbar und im E2E-Test `tests/e2e/flow.spec.ts` abgedeckt.

## 1. Auftraggeber: vom Bedarf zur Vergabe (Anna Bauer, Rheinwerk, Inhaberin)
1. **Dashboard** `/app` zeigt offene Aufgaben, laufende Ausschreibungen und Budgetlage.
2. **Neuer Auftrag** `/app/neu`: „Einzelnes Gewerk“ oder „Mehrere Gewerke“, Entwürfe fortsetzen.
3. Kurzbeschreibung eingeben, KI schlägt Gewerke vor (bestätigungspflichtig) oder Gewerk manuell wählen.
4. Projekt wählen oder neu anlegen, Fragenkatalog beantworten. Pflichtfragen werden markiert, Folgefragen erscheinen
   nur, wenn sie relevant sind.
5. LV wird erzeugt und im LV-Editor geprüft und ergänzt.
6. Bedingungen (Vertragsart, Fristen, Ausführungszeitraum, Einbehalt) und Sichtbarkeit festlegen, prüfen, veröffentlichen.
7. Handwerker einladen (E-Mail landet im Postausgang mit Status „nicht versendet (Demo)“).
8. Nach Angebotsfrist: **Preisspiegel** öffnen, Vergabevermerk schreiben, vergeben. Nicht berücksichtigte Bieter
   werden benachrichtigt.

## 2. Handwerker: vom Fund zum Angebot (Schneider Trockenbau)
1. `/app/passend` zeigt Ausschreibungen passend zu Gewerken und Einsatzradius, `/app/einladungen` direkte Einladungen.
2. Ausschreibung ansehen, Dokumente herunterladen, Fragen stellen, merken.
3. Angebot starten, Einheitspreise eintragen (Summen live), Zwischenspeichern, Abgeben. Bis zur Frist zurückziehbar.
4. Bei Zuschlag erscheint der Auftrag unter `/app/auftraege`.

## 3. Ausführung und Abrechnung
1. Handwerker stellt **Nachtrag**; Bauleiter oder Projektleiter genehmigt. Erst genehmigte Nachträge erhöhen die Auftragssumme.
2. Handwerker erstellt **Abschlagsrechnung** (Menge oder % je Position), reicht ein.
3. Auftraggeber: Bauleiter prüft sachlich, Kaufmann prüft kaufmännisch, eine **andere Person** gibt die Zahlung frei.
4. Zahlung wird manuell erfasst (Teil- oder Vollzahlung). Kein echter Zahlungsauslöser.
5. Controlling und Cashflow aktualisieren sich sofort.

## 4. Bank
1. Auftraggeber erteilt der Bank im Projekt Zugriff.
2. Kreditsachbearbeiter (`kredit@musterbank.demo.bau`) sieht unter `/app/bank` nur freigegebene Projekte und lädt den
   Bankreport (Excel) herunter. Jeder Abruf wird protokolliert. Ohne Freigabe: 404.

## 5. Plattform-Admin
Gewerke ein-/ausschalten, Fragetexte und Pflichtangaben ändern, Postausgang und Audit-Protokoll einsehen.
