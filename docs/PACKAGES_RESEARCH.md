# Leistungen bündeln: Recherche und Umsetzung (Stand 02.12.2026)

Frage: Wie bündeln Wettbewerber in Deutschland mehrere Leistungen in einer Anfrage, und wann fragen sie nach dem Ort?
Quellen sind öffentliche Seiten und Pressetexte; Formulare wurden **nicht** abgeschickt, keine Konten angelegt.
Bewertung: [v] auf der Quelle gesehen, [E] Einschätzung aus Produkt- und Branchenwissen, nicht im Formular überprüft.

## Beobachtungen
| Anbieter | Bündelung | Ort/PLZ |
|---|---|---|
| MyHammer (Endkunden) | Ein Auftrag je Leistung; für größere Vorhaben eigene Leistungsseiten wie „Bad umbauen“ oder „Badsanierung“, die mehrere Arbeiten in einem Auftrag zusammenfassen [v: my-hammer.de/badezimmer]. Empfehlung, einen Auftrag möglichst vollständig zu beschreiben [v: Blog „Handwerkerauftrag richtig einstellen“]. | PLZ früh im Ablauf [E] |
| Check24 Profis | Anfrage je Dienstleistung, Bündel über Kategorien wie Komplettsanierung [E] | PLZ früh, für Matching [E] |
| Aroundhome | Vorhabensbezogene Strecken (Bad, Dach, Fenster, Dämmung) statt Einzelgewerke; Vermittlung an passende Fachfirmen [v: aroundhome.de] | PLZ meist am Ende vor den Kontaktdaten [E] |
| Cosuno (B2B) | Vergabe in Paketen/Losen: mehrere Leistungsbereiche eines LV werden gemeinsam an Nachunternehmer gegeben oder als Einzelgewerke [v: cosuno.com, Vergabe-Report Bau 2024 via baulinks.de] | Projektadresse als Projektstammdatum [E] |
| Öffentliche Vergabe | Grundsatz Losvergabe (Fach- und Teillose), Gesamtvergabe nur begründet [v: Themenblatt „Los- oder Gesamtvergabe“, Bremen] | – |
| Planungsleistungen | Ausschreibung nach HOAI-Leistungsphasen (LPH 1–9), oft gestuft beauftragt [v: baunetzwissen.de, ibau.de Glossar] | – |

## Abgeleitete Muster
1. **Vorhabens-Pakete** statt nur Einzelgewerke (Bad, Dachgeschoss, energetische Sanierung) für Einsteiger.
2. **Mehrfachauswahl** mit Kästchen und „ganzer Bereich“ für Profis (z. B. Rohbau & Tragwerk).
3. **Vergabeart sichtbar wählen**: einzeln je Leistung (Fachlose) oder als Paket an einen Anbieter (Generalunternehmer).
4. **Ort erst später**: zuerst das Vorhaben, dann Termin und Ort. Senkt die Einstiegshürde; der Ort ist erst für das Matching nötig.
5. **Planung gehört dazu**: Architektur nach LPH, Fachplanung, Gutachten und SiGeKo wie Gewerke wählbar und bündelbar.

## Umsetzung
- Tabelle `trade_packages` (Seed aus `TRADE_PACKAGES` in `src/db/catalog.ts`): Badsanierung, Dachgeschossausbau, Wohnung sanieren,
  Rohbau komplett, Energetische Sanierung, Planung Neubau, Planung Umbau/Sanierung.
- Öffentlicher Assistent, Schritt 1: Pakete, Kategorien mit „Ganzen Bereich wählen“, Kästchen je Leistung, bis zu 12 Leistungen.
  Ab zwei Leistungen Auswahl „Einzeln je Leistung“ oder „Als Paket an einen Anbieter“.
- Paketvergabe (`scope = "gc"`): **eine** Ausschreibung mit gemeinsamem LV (je Leistung ein Titel), `tenders.package_trade_ids`
  enthält alle Leistungen. Die Ausschreibung erscheint im Marktplatz-Filter bei jeder enthaltenen Leistung.
  Betriebsempfehlungen richten sich vorerst nach der ersten Leistung des Pakets (offen: Abdeckung aller Paketleistungen bewerten).
- Kategorie „Planung & Gutachten“ mit Fragenkatalogen in der Datenbank; LV-Positionen je gewählter Leistungsphase bzw. Leistung als Pauschale.
  Honorare nach HOAI berechnet die Plattform nicht.
- PLZ: nicht mehr auf den Leistungsseiten; im Assistenten erst im Schritt „Ort“.

Quellen: https://www.my-hammer.de/badezimmer, https://www.my-hammer.de/blog/7-1-profitipps-handwerkerauftrag-richtig-einstellen,
https://aroundhome.de/, https://cosuno.com, https://www.baulinks.de/webplugin/2024/0429.php4,
https://www.wirtschaft.bremen.de/sixcms/media.php/13/Themenblatt%20Los-%20oder%20Gesamtvergabe.pdf,
https://www.baunetzwissen.de/controlling-und-management/fachwissen/honorar-und-abrechnung/leistungsphase-7---mitwirkung-bei-der-vergabe-8580843,
https://www.ibau.de/akademie/glossar/leistungsphasen-nach-hoai/
