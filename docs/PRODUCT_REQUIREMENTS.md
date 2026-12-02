# Produktanforderungen

## Vision
Eine Plattform, die so einfach ist wie ein Handwerkerportal und so belastbar wie Vergabe- und Controllingsoftware für
Bauunternehmen. Bauherren, Projektentwickler und Generalunternehmer schreiben Leistungen aus, Nachunternehmer geben
Angebote ab, und nach der Vergabe läuft der gesamte Geldfluss (Nachträge, Abschläge, Freigaben, Zahlungen, Bankreport)
über dieselbe Datenbasis. Der Wettbewerbsvergleich steht in [COMPETITOR_RESEARCH.md](COMPETITOR_RESEARCH.md).

## Zielgruppen und Rollen
| Organisationstyp | Typische Nutzer | Hauptziele |
|---|---|---|
| Auftraggeber (`client`) | Inhaber, Projektleiter, Bauleiter, Architekt, Kaufmann, Buchhaltung | Ausschreiben, vergleichen, vergeben, Kosten steuern |
| Auftragnehmer (`contractor`) | Inhaber, Kalkulator, Mitarbeiter | Passende Aufträge finden, Angebot abgeben, abrechnen |
| Beides (`both`) | GU/Nachunternehmer gleichzeitig | Beide Seiten in einer Organisation |
| Bank (`bank`) | Kreditsachbearbeiter | Lesender Bankreport für freigegebene Projekte |
| Plattform (`platform`) | Admin | Gewerke, Fragen, Postausgang, Protokoll pflegen |

Rechte je Rolle: `src/lib/permissions.ts` (13 Rechte, 9 Rollen), siehe [SECURITY.md](SECURITY.md).

## Funktionsumfang Phase 1 (umgesetzt)
1. **Registrierung und Anmeldung** mit Organisation, PLZ-Geokoordinate, Rollen, Organisationswechsel.
2. **Auftrag erstellen in 11 Schritten** mit Autosave: KI-Kurzbeschreibung (optional), Art, Projekt, Gewerke,
   dynamischer Fragenkatalog, Details, Dokumente, LV, Bedingungen, Veröffentlichung, Prüfung. Details in
   [ORDER_CREATION_FLOW.md](ORDER_CREATION_FLOW.md).
3. **Leistungsverzeichnis**: automatisch aus Antworten erzeugt, voll editierbar (Inline-Bearbeitung, Abschnitte,
   Verschieben, Duplizieren, Excel-Einfügen, Excel-Export), performant bis mindestens 520 Positionen.
4. **Ausschreibung**: Sichtbarkeit öffentlich, eingeladen oder Netzwerk; Einladungen per E-Mail (nur Postausgang, nicht
   versendet) oder an Organisationen; Bieterfragen; Fristen; Bieterschluss.
5. **Angebot**: Einheitspreise je Position, Nebenangebote/Hinweise, Versionen, Abgabe und Rückzug bis zur Frist.
6. **Preisspiegel** mit Min/Max-Markierung, Abweichung zum Mittel, Vergabe mit Vergabevermerk, optional §13b UStG.
7. **Auftrag (Vertrag)** mit unveränderlichen Versionen, Nachträgen (Stellen, Genehmigen, Ablehnen).
8. **Rechnungen**: kumulative Abschlags- und Schlussrechnungen, Nachlass, Sicherheitseinbehalt, Abzug Vorrechnungen,
   USt bzw. §13b, dreistufige Freigabe mit Vier-Augen-Prinzip, manuelle Zahlungserfassung.
9. **Baukostencontrolling** je Projekt und Kostengruppe (DIN 276): Budget, Vergabe, Nachträge, Abrechnung, Prognose,
   Cashflow, Diagramme.
10. **Bankreport** als Excel und Bankansicht nur mit ausdrücklich erteiltem Zugriff.
11. **Marktplatz für Handwerker**: passende Ausschreibungen (Gewerk + Umkreis), Merkliste, Einladungen, Netzwerk.
12. **Administration**: Gewerke aktivieren, Fragen bearbeiten, Postausgang (Demo), Audit-Protokoll.

## Nichtfunktionale Anforderungen
- Beträge exakt (Cent, decimal.js), keine Gleitkommazahlen.
- Mobil bedienbar ab 360 px ohne horizontales Scrollen.
- Jede Aktion mit Rückmeldung (Fehler, Erfolg, „Gespeichert“).
- Nachvollziehbarkeit: Audit-Log, Versionen, sha256-Festschreibung.
- DSGVO: Datensparsamkeit, keine Echtdaten in Entwicklung, Hosting in der EU vorgesehen.

## Ausdrücklich nicht in Phase 1
Echter E-Mail-Versand, echte Zahlungen, GAEB-Import/Export, E-Rechnung (XRechnung/ZUGFeRD), Bautagebuch, Chat in Echtzeit.
Siehe [ROADMAP.md](ROADMAP.md).
