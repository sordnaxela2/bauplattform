/**
 * Stammdaten für Gewerke und Fragenkataloge. Wird per Seed in die Datenbank geschrieben und dort
 * von Administratoren gepflegt (Admin → Gewerke / Fragenkataloge). Das Frontend liest ausschließlich
 * aus der Datenbank.
 */
type Opt = [value: string, label: string, help?: string];
type Cond = { key: string; op: string; value?: unknown };
export type CatalogQuestion = {
  key: string; label: string; type: "single_choice" | "multi_choice" | "number" | "text" | "textarea" | "boolean" | "date";
  help?: string; unit?: string; required?: boolean; technical?: boolean; min?: number; max?: number;
  options?: Opt[]; visibleIf?: Cond[][];
};
export type CatalogRule = {
  key: string; section: string; short: string; long?: string; unit: string; qty: string;
  when?: Cond[][]; append?: Record<string, Record<string, string>>; optional?: boolean;
};
export type CatalogTrade = {
  key: string; name: string; keywords?: string[]; din?: string; icon?: string; description?: string;
  children?: { key: string; name: string; keywords?: string[] }[];
  questions?: CatalogQuestion[]; rules?: CatalogRule[];
};

const has = (key: string, value: string): Cond[][] => [[{ key, op: "includes", value }]];
const eq = (key: string, value: unknown): Cond[][] => [[{ key, op: "eq", value }]];

const YESNO: Opt[] = [["yes", "Ja"], ["no", "Nein"]];
const MATERIAL: CatalogQuestion = {
  key: "material_by", label: "Wer stellt das Material?", type: "single_choice",
  options: [["contractor", "Der Handwerksbetrieb (Lieferung und Montage)"], ["client", "Ich stelle das Material (nur Montage)"]],
};
const PLANS: CatalogQuestion = {
  key: "plans_available", label: "Sind Pläne vorhanden?", type: "single_choice",
  help: "Grundrisse oder Ausführungspläne helfen Anbietern, genau zu kalkulieren. Sie können sie im Schritt Dokumente hochladen.",
  options: [["yes", "Ja, Pläne liegen vor"], ["partial", "Teilweise / Skizzen"], ["no", "Nein"]],
};
const QUALITY: CatalogQuestion = {
  key: "surface_quality", label: "Welche Oberflächenqualität wird benötigt?", type: "single_choice", technical: true,
  help: "Q1 = Grundverspachtelung (z. B. für Fliesen), Q2 = Standard für Raufaser/matte Anstriche, Q3 = erhöhte Anforderungen, Q4 = höchste Anforderung bei Streiflicht/glänzenden Oberflächen.",
  options: [["q1", "Q1 – Grundverspachtelung"], ["q2", "Q2 – Standard"], ["q3", "Q3 – erhöht"], ["q4", "Q4 – vollflächig, höchste Anforderung"]],
};

export const TRADE_CATEGORIES: { key: string; name: string; trades: CatalogTrade[] }[] = [
  {
    key: "vorbereitung", name: "Vorbereitung & Erdarbeiten", trades: [
      { key: "baustelleneinrichtung", name: "Baustelleneinrichtung", din: "390", keywords: ["Container", "Bauzaun", "Baustrom"] },
      { key: "erdarbeiten", name: "Erdarbeiten", din: "310", keywords: ["Aushub", "Baugrube", "Verfüllung"],
        children: [{ key: "erdarbeiten-aushub", name: "Baugrubenaushub" }, { key: "erdarbeiten-verbau", name: "Verbau und Wasserhaltung" }] },
      { key: "abbruch", name: "Abbrucharbeiten", din: "210", keywords: ["Rückbau", "Entkernung", "Abriss"],
        children: [{ key: "abbruch-entkernung", name: "Entkernung" }, { key: "abbruch-komplett", name: "Komplettabbruch" }, { key: "abbruch-schadstoff", name: "Schadstoffsanierung (Asbest, KMF)" }] },
      { key: "entsorgung", name: "Entsorgung", din: "210", keywords: ["Container", "Bauschutt"] },
    ],
  },
  {
    key: "rohbau", name: "Rohbau & Tragwerk", trades: [
      {
        key: "rohbau", name: "Rohbau", din: "330", keywords: ["Mauerwerk", "Beton", "Bodenplatte", "Keller"],
        children: [
          { key: "betonarbeiten", name: "Betonarbeiten", keywords: ["Stahlbeton", "Decke", "Bodenplatte"] },
          { key: "mauerarbeiten", name: "Mauerarbeiten", keywords: ["Kalksandstein", "Ziegel", "Porenbeton"] },
          { key: "schalung-bewehrung", name: "Schalungs- und Bewehrungsarbeiten" },
        ],
        questions: [
          { key: "floors", label: "Wie viele Geschosse hat das Gebäude (oberirdisch)?", type: "number", unit: "Geschosse", min: 1, max: 60, required: true },
          { key: "gross_floor_area", label: "Wie groß ist die Bruttogrundfläche (BGF) ungefähr?", type: "number", unit: "m²", min: 1, help: "Summe der Grundflächen aller Geschosse inkl. Wände. Steht meist in der Baubeschreibung." },
          { key: "basement", label: "Ist das Gebäude unterkellert?", type: "single_choice", options: [["full", "Voll unterkellert"], ["partial", "Teilweise"], ["none", "Nicht unterkellert"]] },
          { key: "foundation", label: "Welche Gründungsart ist vorgesehen?", type: "single_choice", technical: true, help: "Wird durch Statik und Bodengutachten festgelegt. Wählen Sie „Noch nicht bekannt“, wenn diese noch fehlen.",
            options: [["slab", "Bodenplatte"], ["strip", "Streifenfundamente"], ["piles", "Pfahlgründung"], ["other", "Sonstige"]] },
          { key: "works", label: "Welche Rohbauleistungen sollen angeboten werden?", type: "multi_choice", required: true,
            options: [["masonry", "Mauerwerk"], ["concrete", "Stahlbetonarbeiten"], ["formwork", "Schalungsarbeiten"], ["reinforcement", "Bewehrungsarbeiten"], ["earthwork", "Erdarbeiten / Aushub"]] },
          { key: "masonry_area", label: "Mauerwerksfläche", type: "number", unit: "m²", min: 0, visibleIf: has("works", "masonry") },
          { key: "masonry_type", label: "Welches Mauerwerk?", type: "single_choice", technical: true, visibleIf: has("works", "masonry"),
            options: [["ks", "Kalksandstein"], ["ziegel", "Ziegel"], ["porenbeton", "Porenbeton"], ["other", "Sonstiges"]] },
          { key: "concrete_volume", label: "Betonmenge", type: "number", unit: "m³", min: 0, visibleIf: has("works", "concrete") },
          { key: "formwork_area", label: "Schalungsfläche", type: "number", unit: "m²", min: 0, visibleIf: has("works", "formwork") },
          { key: "rebar_tons", label: "Bewehrungsstahl", type: "number", unit: "t", min: 0, visibleIf: has("works", "reinforcement") },
          { key: "slab_type", label: "Welche Deckenart ist geplant?", type: "single_choice", technical: true,
            options: [["ortbeton", "Ortbetondecke"], ["filigran", "Filigrandecke / Halbfertigteil"], ["fertigteil", "Fertigteildecke"], ["holz", "Holzbalkendecke"]] },
          { key: "site_access", label: "Wie ist die Baustelle zugänglich?", type: "single_choice",
            options: [["good", "Gut, LKW-befahrbar"], ["limited", "Eingeschränkt (Innenstadt, enge Zufahrt)"], ["difficult", "Schwierig"]] },
          { key: "crane", label: "Wird ein Kran benötigt?", type: "single_choice", options: [["contractor", "Ja, vom Rohbauer zu stellen"], ["client", "Ja, wird bauseits gestellt"], ["no", "Nein"]] },
          { key: "statics", label: "Liegt eine Statik vor?", type: "single_choice", technical: true, options: [["yes", "Ja, geprüft"], ["draft", "In Bearbeitung"], ["no", "Nein"]] },
          PLANS,
        ],
        rules: [
          { key: "be", section: "Baustelleneinrichtung", short: "Baustelleneinrichtung Rohbau", long: "Einrichten, Vorhalten und Räumen der Baustelle für die Rohbauarbeiten.", unit: "psch", qty: "1" },
          { key: "crane", section: "Baustelleneinrichtung", short: "Turmdrehkran vorhalten", unit: "psch", qty: "1", when: eq("crane", "contractor") },
          { key: "masonry", section: "Mauerarbeiten", short: "Mauerwerk herstellen", unit: "m²", qty: "masonry_area", when: has("works", "masonry"),
            append: { masonry_type: { "*": "Material: {value}.", __unknown__: "Steinart und Wandstärke gemäß Statik – vom Auftraggeber noch festzulegen." } } },
          { key: "concrete", section: "Stahlbetonarbeiten", short: "Beton liefern und einbauen", unit: "m³", qty: "concrete_volume", when: has("works", "concrete"),
            long: "Festigkeitsklasse und Expositionsklasse gemäß Statik." },
          { key: "formwork", section: "Stahlbetonarbeiten", short: "Schalung herstellen und beseitigen", unit: "m²", qty: "formwork_area", when: has("works", "formwork") },
          { key: "rebar", section: "Stahlbetonarbeiten", short: "Bewehrung liefern, schneiden, biegen, verlegen", unit: "t", qty: "rebar_tons", when: has("works", "reinforcement") },
        ],
      },
      { key: "geruestbau", name: "Gerüstbau", din: "390", keywords: ["Fassadengerüst", "Arbeitsgerüst"] },
      { key: "zimmerer", name: "Zimmererarbeiten", din: "360", keywords: ["Dachstuhl", "Holzbau"] },
      { key: "stahlbau", name: "Stahlbau", din: "330" },
    ],
  },
  {
    key: "huelle", name: "Gebäudehülle", trades: [
      { key: "dachdecker", name: "Dachdeckerarbeiten", din: "363", keywords: ["Dach", "Ziegel", "Flachdach", "Abdichtung"],
        children: [{ key: "dach-steildach", name: "Steildach" }, { key: "dach-flachdach", name: "Flachdachabdichtung" }, { key: "dach-klempner", name: "Klempnerarbeiten / Dachentwässerung" }] },
      { key: "fensterbau", name: "Fensterbau", din: "334", keywords: ["Fenster", "Haustür", "Rollladen"] },
      { key: "fassade", name: "Fassadenbau", din: "335", keywords: ["Vorhangfassade", "Klinker"] },
      { key: "waermedaemmung", name: "Wärmedämmung / WDVS", din: "335", keywords: ["WDVS", "Dämmung", "energetisch"] },
      { key: "putz", name: "Putzarbeiten", din: "345", keywords: ["Innenputz", "Außenputz"] },
    ],
  },
  {
    key: "ausbau", name: "Innenausbau", trades: [
      {
        key: "trockenbau", name: "Trockenbau", din: "342", icon: "panel",
        keywords: ["Trennwand", "Ständerwand", "Rigips", "Gipskarton", "abgehängte Decke", "Vorsatzschale", "Akustikdecke"],
        description: "Nichttragende Trennwände, abgehängte Decken, Vorsatzschalen und Verkleidungen.",
        children: [
          { key: "trockenbau-waende", name: "Trennwände" },
          { key: "trockenbau-decken", name: "Abgehängte Decken" },
          { key: "trockenbau-vorsatzschalen", name: "Vorsatzschalen und Verkleidungen" },
        ],
        questions: [
          { key: "services", label: "Welche Leistungen werden benötigt?", type: "multi_choice", required: true,
            help: "Mehrfachauswahl möglich.",
            options: [["walls", "Nichttragende Trennwände", "Neue Wände zum Unterteilen von Räumen"], ["ceilings", "Abgehängte Decken", "Unterkonstruktion mit Gipsplatten unter der Rohdecke"],
              ["linings", "Vorsatzschalen", "Verkleidung vorhandener Wände, z. B. für Installationen"], ["fireboard", "Brandschutzverkleidungen", "z. B. Stützen, Träger, Schächte"]] },
          { key: "wall_length", label: "Wie lang sind die neuen Wände insgesamt?", type: "number", unit: "m", min: 0, max: 100000, required: true, visibleIf: has("services", "walls"),
            help: "Summe aller Wandlängen in Metern. Eine Schätzung genügt; Mengen können später im Leistungsverzeichnis korrigiert werden." },
          { key: "room_height", label: "Welche Raumhöhe liegt vor?", type: "number", unit: "m", min: 1.5, max: 20, required: true, help: "Lichte Höhe vom Rohfußboden bis zur Rohdecke.",
            visibleIf: [[{ key: "services", op: "includes", value: "walls" }], [{ key: "services", op: "includes", value: "linings" }]] },
          { key: "wall_system", label: "Welche Wandkonstruktion?", type: "single_choice", technical: true, visibleIf: has("services", "walls"),
            help: "Wenn Sie unsicher sind, wählen Sie „Noch nicht bekannt“. Anbieter können dann einen Vorschlag machen.",
            options: [["cw50_1", "Metallständer CW 50, einfach beplankt"], ["cw75_2", "Metallständer CW 75, doppelt beplankt"], ["cw100_2", "Metallständer CW 100, doppelt beplankt"], ["double", "Doppelständerwand (erhöhter Schallschutz)"]] },
          { key: "door_openings", label: "Wie viele Türöffnungen sind in den neuen Wänden vorzusehen?", type: "number", unit: "Stück", min: 0, max: 5000, visibleIf: has("services", "walls") },
          { key: "insulation", label: "Sollen die Wände gedämmt werden (Mineralwolle)?", type: "single_choice", options: YESNO, visibleIf: has("services", "walls") },
          { key: "ceiling_area", label: "Wie groß ist die Deckenfläche?", type: "number", unit: "m²", min: 0, max: 1000000, required: true, visibleIf: has("services", "ceilings") },
          { key: "ceiling_type", label: "Welche Deckenart?", type: "single_choice", visibleIf: has("services", "ceilings"),
            options: [["gk", "Glatte Gipsplattendecke"], ["acoustic", "Akustikdecke (gelocht)"], ["grid", "Rasterdecke (Mineralfaser)"]] },
          { key: "ceiling_hang", label: "Abhängehöhe der Decke", type: "number", unit: "cm", min: 0, max: 300, visibleIf: has("services", "ceilings") },
          { key: "lining_length", label: "Länge der Vorsatzschalen", type: "number", unit: "m", min: 0, visibleIf: has("services", "linings") },
          { key: "fireboard_desc", label: "Was soll brandschutztechnisch verkleidet werden?", type: "textarea", visibleIf: has("services", "fireboard") },
          { key: "board_type", label: "Welche Beplankung wird benötigt?", type: "single_choice", technical: true,
            options: [["gkb", "Gipskartonplatte Standard (GKB)"], ["gkf", "Feuerschutzplatte (GKF)"], ["gkbi", "Imprägniert für Feuchträume (GKBI/H2)"], ["gf", "Gipsfaserplatte"]] },
          { key: "fire_protection", label: "Bestehen Brandschutzanforderungen?", type: "single_choice", technical: true,
            help: "Brandschutzanforderungen ergeben sich aus dem Brandschutzkonzept. Die Plattform legt diese nicht fest.",
            options: [["none", "Keine"], ["ei30", "Feuerwiderstand EI 30 (F30)"], ["ei60", "EI 60 (F60)"], ["ei90", "EI 90 (F90)"]] },
          { key: "sound_protection", label: "Bestehen Schallschutzanforderungen?", type: "single_choice", technical: true,
            options: [["none", "Keine besonderen"], ["standard", "Normaler Schallschutz (DIN 4109)"], ["increased", "Erhöhter Schallschutz"]] },
          QUALITY,
          { key: "humid_rooms", label: "Sind Feuchträume (Bäder) betroffen?", type: "single_choice", options: YESNO },
          MATERIAL,
          PLANS,
          { key: "floor_access", label: "In welchem Geschoss wird gearbeitet und gibt es einen Aufzug?", type: "single_choice",
            options: [["eg", "Erdgeschoss"], ["og_lift", "Obergeschoss mit Aufzug"], ["og_nolift", "Obergeschoss ohne Aufzug"], ["mixed", "Mehrere Geschosse"]] },
        ],
        rules: [
          { key: "be", section: "Baustelleneinrichtung", short: "Baustelleneinrichtung Trockenbau", long: "Einrichten, Vorhalten und Räumen der Baustelleneinrichtung inkl. Materiallagerung.", unit: "psch", qty: "1" },
          { key: "walls", section: "Trennwände", short: "Nichttragende Montagewand herstellen", unit: "m²", qty: "wall_length * room_height", when: has("services", "walls"),
            long: "Nichttragende Trennwand als Metallständerwand nach DIN 18183-1, Anschlüsse an angrenzende Bauteile.",
            append: {
              wall_system: { cw50_1: "System: CW 50, einfach beplankt.", cw75_2: "System: CW 75, doppelt beplankt.", cw100_2: "System: CW 100, doppelt beplankt.", double: "System: Doppelständerwand.", __unknown__: "Wandsystem: vom Bieter vorzuschlagen und anzugeben." },
              board_type: { gkb: "Beplankung: GKB.", gkf: "Beplankung: GKF.", gkbi: "Beplankung: GKBI/H2 (imprägniert).", gf: "Beplankung: Gipsfaserplatte." },
              fire_protection: { ei30: "Feuerwiderstand EI 30 mit Nachweis.", ei60: "Feuerwiderstand EI 60 mit Nachweis.", ei90: "Feuerwiderstand EI 90 mit Nachweis.", __unknown__: "Brandschutzanforderung: vom Auftraggeber noch zu klären." },
              sound_protection: { increased: "Erhöhter Schallschutz.", __unknown__: "Schallschutzanforderung: vom Auftraggeber noch zu klären." },
            } },
          { key: "insulation", section: "Trennwände", short: "Mineralwolle-Dämmung in Montagewand", unit: "m²", qty: "wall_length * room_height", when: [[{ key: "services", op: "includes", value: "walls" }, { key: "insulation", op: "eq", value: "yes" }]] },
          { key: "doors", section: "Trennwände", short: "Türöffnung mit UA-Profilen ausbilden", unit: "Stk", qty: "door_openings", when: [[{ key: "services", op: "includes", value: "walls" }, { key: "door_openings", op: "gt", value: 0 }]] },
          { key: "ceilings", section: "Decken", short: "Abgehängte Decke herstellen", unit: "m²", qty: "ceiling_area", when: has("services", "ceilings"),
            append: { ceiling_type: { gk: "Ausführung: glatte Gipsplattendecke.", acoustic: "Ausführung: Akustikdecke, gelocht.", grid: "Ausführung: Rasterdecke Mineralfaser." }, ceiling_hang: { "*": "Abhängehöhe: {value} cm." } } },
          { key: "linings", section: "Vorsatzschalen", short: "Vorsatzschale herstellen", unit: "m²", qty: "lining_length * room_height", when: has("services", "linings") },
          { key: "fireboard", section: "Brandschutz", short: "Brandschutzverkleidung", long: "Umfang gemäß Beschreibung des Auftraggebers; Menge vom Bieter zu prüfen.", unit: "psch", qty: "1", when: has("services", "fireboard") },
          { key: "filling_walls", section: "Oberflächen", short: "Verspachtelung Wandflächen (beidseitig)", unit: "m²", qty: "wall_length * room_height * 2", when: has("services", "walls"),
            append: { surface_quality: { q1: "Qualitätsstufe Q1.", q2: "Qualitätsstufe Q2.", q3: "Qualitätsstufe Q3.", q4: "Qualitätsstufe Q4.", __unknown__: "Qualitätsstufe: noch festzulegen." } } },
          { key: "filling_ceilings", section: "Oberflächen", short: "Verspachtelung Deckenflächen", unit: "m²", qty: "ceiling_area", when: [[{ key: "services", op: "includes", value: "ceilings" }, { key: "ceiling_type", op: "eq", value: "gk" }]],
            append: { surface_quality: { q1: "Qualitätsstufe Q1.", q2: "Qualitätsstufe Q2.", q3: "Qualitätsstufe Q3.", q4: "Qualitätsstufe Q4." } } },
          { key: "hourly", section: "Stundenlohnarbeiten", short: "Stundenlohnarbeiten Facharbeiter (Bedarfsposition)", unit: "h", qty: "10", optional: true },
        ],
      },
      { key: "estrich", name: "Estricharbeiten", din: "352", keywords: ["Zementestrich", "Fließestrich", "Heizestrich"] },
      {
        key: "fliesen", name: "Fliesenarbeiten", din: "352", keywords: ["Fliesen", "Bad", "Naturstein"],
        questions: [
          { key: "areas", label: "Wo sollen Fliesen verlegt werden?", type: "multi_choice", required: true, options: [["floor", "Boden"], ["wall", "Wand"]] },
          { key: "floor_area", label: "Bodenfläche", type: "number", unit: "m²", min: 0, required: true, visibleIf: has("areas", "floor") },
          { key: "wall_area", label: "Wandfläche", type: "number", unit: "m²", min: 0, required: true, visibleIf: has("areas", "wall") },
          { key: "tile_format", label: "Welches Fliesenformat?", type: "single_choice", options: [["small", "Bis 30 × 60 cm"], ["large", "Großformat ab 60 × 60 cm"], ["mosaic", "Mosaik"]] },
          { key: "sealing", label: "Ist eine Verbundabdichtung erforderlich (Duschbereiche)?", type: "single_choice", technical: true, options: YESNO },
          { key: "remove_old", label: "Müssen alte Fliesen entfernt werden?", type: "single_choice", options: YESNO },
          MATERIAL,
        ],
        rules: [
          { key: "remove", section: "Vorarbeiten", short: "Alte Fliesen entfernen und entsorgen", unit: "m²", qty: "floor_area + wall_area", when: eq("remove_old", "yes") },
          { key: "seal", section: "Abdichtung", short: "Verbundabdichtung herstellen", unit: "m²", qty: "floor_area", when: eq("sealing", "yes") },
          { key: "floor", section: "Bodenfliesen", short: "Bodenfliesen verlegen", unit: "m²", qty: "floor_area", when: has("areas", "floor"),
            append: { tile_format: { small: "Format bis 30 × 60 cm.", large: "Großformat ab 60 × 60 cm.", mosaic: "Mosaik." } } },
          { key: "wall", section: "Wandfliesen", short: "Wandfliesen verlegen", unit: "m²", qty: "wall_area", when: has("areas", "wall") },
        ],
      },
      {
        key: "bodenbelag", name: "Bodenbelagsarbeiten", din: "352", keywords: ["Vinyl", "Linoleum", "Teppich", "Designbelag", "Boden"],
        children: [{ key: "parkett", name: "Parkettarbeiten", keywords: ["Parkett", "Dielen", "Holzboden"] }],
        questions: [
          { key: "units", label: "In wie vielen Wohnungen bzw. Bereichen?", type: "number", unit: "Einheiten", min: 1 },
          { key: "floor_area", label: "Wie groß ist die Bodenfläche insgesamt?", type: "number", unit: "m²", min: 0, required: true },
          { key: "covering", label: "Welcher Belag ist gewünscht?", type: "single_choice", required: true,
            options: [["vinyl", "Vinyl / Designbelag"], ["linoleum", "Linoleum"], ["carpet", "Teppich"], ["parquet", "Parkett"], ["laminate", "Laminat"]] },
          { key: "remove_old", label: "Muss ein alter Belag entfernt werden?", type: "single_choice", options: YESNO },
          { key: "substrate", label: "Wie ist der Zustand des Untergrunds?", type: "single_choice",
            options: [["good", "Eben und tragfähig"], ["leveling", "Ausgleich erforderlich"], ["unknown_check", "Muss geprüft werden"]] },
          { key: "skirting", label: "Länge der Sockelleisten", type: "number", unit: "m", min: 0 },
          MATERIAL,
        ],
        rules: [
          { key: "remove", section: "Vorarbeiten", short: "Altbelag aufnehmen und entsorgen", unit: "m²", qty: "floor_area", when: eq("remove_old", "yes") },
          { key: "level", section: "Vorarbeiten", short: "Untergrund spachteln / ausgleichen", unit: "m²", qty: "floor_area", when: eq("substrate", "leveling") },
          { key: "lay", section: "Belagsarbeiten", short: "Bodenbelag liefern und verlegen", unit: "m²", qty: "floor_area",
            append: { covering: { "*": "Belag: {value}." } } },
          { key: "skirt", section: "Belagsarbeiten", short: "Sockelleisten liefern und montieren", unit: "m", qty: "skirting", when: [[{ key: "skirting", op: "gt", value: 0 }]] },
        ],
      },
      {
        key: "maler", name: "Malerarbeiten", din: "345", keywords: ["Streichen", "Anstrich", "Tapezieren", "Lackieren"],
        children: [{ key: "maler-innen", name: "Innenanstrich" }, { key: "maler-fassade", name: "Fassadenanstrich" }, { key: "tapezieren", name: "Tapezierarbeiten" }],
        questions: [
          { key: "location", label: "Innen- oder Außenbereich?", type: "single_choice", required: true, options: [["inside", "Innen"], ["outside", "Außen / Fassade"], ["both", "Beides"]] },
          { key: "building_state", label: "Neubau oder Bestand?", type: "single_choice", options: [["new", "Neubau"], ["existing", "Bestand, bewohnt"], ["existing_empty", "Bestand, leerstehend"]] },
          { key: "wall_area", label: "Wandfläche innen", type: "number", unit: "m²", min: 0, required: true, help: "Faustregel: Wohnfläche × 2,5 ≈ Wandfläche.",
            visibleIf: [[{ key: "location", op: "eq", value: "inside" }], [{ key: "location", op: "eq", value: "both" }]] },
          { key: "ceiling_area", label: "Deckenfläche innen", type: "number", unit: "m²", min: 0,
            visibleIf: [[{ key: "location", op: "eq", value: "inside" }], [{ key: "location", op: "eq", value: "both" }]] },
          { key: "facade_area", label: "Fassadenfläche", type: "number", unit: "m²", min: 0, required: true,
            visibleIf: [[{ key: "location", op: "eq", value: "outside" }], [{ key: "location", op: "eq", value: "both" }]] },
          { key: "substrate", label: "Wie ist der Zustand des Untergrunds?", type: "single_choice", options: [["good", "Gut, nur Anstrich"], ["minor", "Kleine Schäden / Risse"], ["poor", "Stark beschädigt"]] },
          { key: "remove_wallpaper", label: "Müssen alte Tapeten entfernt werden?", type: "single_choice", options: YESNO,
            visibleIf: [[{ key: "location", op: "neq", value: "outside" }]] },
          { key: "filler", label: "Sind Spachtelarbeiten erforderlich?", type: "single_choice", options: [["none", "Nein"], ["partial", "Teilweise"], ["full", "Vollflächig"]] },
          QUALITY,
          { key: "scaffold", label: "Sind Gerüst oder Hebebühne erforderlich?", type: "single_choice",
            visibleIf: [[{ key: "location", op: "neq", value: "inside" }]], options: [["contractor", "Ja, vom Maler zu stellen"], ["client", "Ja, wird bauseits gestellt"], ["no", "Nein"]] },
        ],
        rules: [
          { key: "wallpaper", section: "Vorarbeiten", short: "Alte Tapeten entfernen", unit: "m²", qty: "wall_area", when: eq("remove_wallpaper", "yes") },
          { key: "filler", section: "Vorarbeiten", short: "Spachtelarbeiten Wandflächen", unit: "m²", qty: "wall_area", when: [[{ key: "filler", op: "eq", value: "full" }]] },
          { key: "walls", section: "Innenanstrich", short: "Wandflächen streichen", unit: "m²", qty: "wall_area",
            when: [[{ key: "location", op: "eq", value: "inside" }], [{ key: "location", op: "eq", value: "both" }]], long: "Dispersionsfarbe, zweimaliger Anstrich." },
          { key: "ceilings", section: "Innenanstrich", short: "Deckenflächen streichen", unit: "m²", qty: "ceiling_area",
            when: [[{ key: "location", op: "eq", value: "inside" }, { key: "ceiling_area", op: "gt", value: 0 }], [{ key: "location", op: "eq", value: "both" }, { key: "ceiling_area", op: "gt", value: 0 }]] },
          { key: "facade", section: "Fassade", short: "Fassadenanstrich", unit: "m²", qty: "facade_area",
            when: [[{ key: "location", op: "eq", value: "outside" }], [{ key: "location", op: "eq", value: "both" }]] },
          { key: "scaffold", section: "Baustelleneinrichtung", short: "Gerüst stellen und vorhalten", unit: "m²", qty: "facade_area", when: eq("scaffold", "contractor") },
        ],
      },
      { key: "tischler", name: "Tischlerarbeiten", din: "344", keywords: ["Innentüren", "Einbaumöbel"] },
      { key: "schlosser", name: "Schlosserarbeiten", din: "339", keywords: ["Geländer", "Treppen", "Stahl"] },
    ],
  },
  {
    key: "tga", name: "Technische Gebäudeausrüstung", trades: [
      {
        key: "elektro", name: "Elektroinstallation", din: "440", keywords: ["Elektrik", "Strom", "Leitungen", "Steckdosen", "Zählerschrank"],
        questions: [
          { key: "scope", label: "Was soll gemacht werden?", type: "single_choice", required: true,
            options: [["new", "Komplette Neuinstallation"], ["renewal", "Erneuerung im Bestand"], ["extension", "Erweiterung / Teilbereiche"]] },
          { key: "units", label: "Anzahl der Wohn- bzw. Nutzungseinheiten", type: "number", unit: "Einheiten", min: 1, required: true },
          { key: "points_per_unit", label: "Ungefähre Anzahl Schalter/Steckdosen/Auslässe je Einheit", type: "number", unit: "Stück", min: 0,
            help: "Typisch: 40–70 je Wohnung. Bei Unsicherheit „Noch nicht bekannt“." },
          { key: "distribution", label: "Müssen Unterverteilungen erneuert werden?", type: "single_choice", options: YESNO },
          { key: "meter_cabinet", label: "Muss der Zählerschrank erneuert werden?", type: "single_choice", options: YESNO },
          { key: "extras", label: "Zusätzliche Leistungen", type: "multi_choice",
            options: [["data", "Datennetz / Multimedia"], ["intercom", "Klingel-/Gegensprechanlage"], ["smoke", "Rauchwarnmelder"], ["ev", "Wallbox / Ladeinfrastruktur"], ["pv", "Photovoltaik-Anbindung"]] },
          { key: "walls_open", label: "Sind die Wände offen (Rohbau) oder muss geschlitzt werden?", type: "single_choice", options: [["open", "Offen / Rohbau"], ["slots", "Schlitzen und Verputzen nötig"]] },
          PLANS,
        ],
        rules: [
          { key: "be", section: "Baustelleneinrichtung", short: "Baustelleneinrichtung Elektro", unit: "psch", qty: "1" },
          { key: "points", section: "Installation", short: "Installationspunkte (Schalter, Steckdosen, Auslässe) inkl. Leitung", unit: "Stk", qty: "units * points_per_unit" },
          { key: "uv", section: "Verteilungen", short: "Unterverteilung liefern und montieren", unit: "Stk", qty: "units", when: eq("distribution", "yes") },
          { key: "zs", section: "Verteilungen", short: "Zählerschrank erneuern", unit: "psch", qty: "1", when: eq("meter_cabinet", "yes") },
          { key: "smoke", section: "Sonstiges", short: "Rauchwarnmelder liefern und montieren", unit: "Stk", qty: "units * 4", when: has("extras", "smoke") },
          { key: "intercom", section: "Sonstiges", short: "Klingel-/Gegensprechanlage", unit: "psch", qty: "1", when: has("extras", "intercom") },
          { key: "slots", section: "Nebenarbeiten", short: "Schlitze herstellen und verschließen", unit: "m", qty: "units * points_per_unit * 3", when: eq("walls_open", "slots") },
        ],
      },
      { key: "photovoltaik", name: "Photovoltaik", din: "440", keywords: ["PV", "Solar", "Speicher"] },
      {
        key: "sanitaer", name: "Sanitärinstallation", din: "410", keywords: ["Bad", "Wasser", "Abwasser", "WC"],
        questions: [
          { key: "bathrooms", label: "Wie viele Bäder/WCs sind betroffen?", type: "number", unit: "Stück", min: 0, required: true },
          { key: "scope", label: "Umfang", type: "multi_choice", required: true, options: [["pipes", "Leitungen erneuern"], ["objects", "Sanitärobjekte liefern und montieren"], ["stack", "Fallstränge erneuern"]] },
          MATERIAL,
        ],
        rules: [
          { key: "objects", section: "Sanitärobjekte", short: "Badausstattung (WC, Waschtisch, Dusche/Wanne) montieren", unit: "Stk", qty: "bathrooms", when: has("scope", "objects") },
          { key: "pipes", section: "Leitungen", short: "Trinkwasser- und Abwasserleitungen je Bad erneuern", unit: "Stk", qty: "bathrooms", when: has("scope", "pipes") },
          { key: "stack", section: "Leitungen", short: "Fallstrang erneuern", unit: "psch", qty: "1", when: has("scope", "stack") },
        ],
      },
      { key: "heizung", name: "Heizungsbau", din: "420", keywords: ["Wärmepumpe", "Heizkörper", "Fußbodenheizung"] },
      { key: "lueftung", name: "Lüftung und Klimatechnik", din: "430", keywords: ["Lüftungsanlage", "Klima"] },
      { key: "brandschutz", name: "Brandschutz", din: "470", keywords: ["Brandabschottung", "Brandmeldeanlage"] },
      { key: "aufzug", name: "Aufzugstechnik", din: "460", keywords: ["Aufzug", "Lift"] },
    ],
  },
  {
    key: "aussen", name: "Außenanlagen & Service", trades: [
      { key: "aussenanlagen", name: "Außenanlagen", din: "500", keywords: ["Pflaster", "Zufahrt", "Stellplätze"] },
      { key: "galabau", name: "Garten- und Landschaftsbau", din: "570", keywords: ["Garten", "Bepflanzung"] },
      { key: "reinigung", name: "Gebäudereinigung", din: "390", keywords: ["Bauendreinigung", "Grundreinigung"] },
    ],
  },
];

// ---------------------------------------------------------------- Planungsleistungen
/** Leistungsphasen nach § 34 HOAI (Objektplanung Gebäude). Honorare berechnet die Plattform nicht. */
const LPH: Opt[] = [
  ["lp1", "LPH 1 Grundlagenermittlung"], ["lp2", "LPH 2 Vorplanung"], ["lp3", "LPH 3 Entwurfsplanung"], ["lp4", "LPH 4 Genehmigungsplanung"],
  ["lp5", "LPH 5 Ausführungsplanung"], ["lp6", "LPH 6 Vorbereitung der Vergabe"], ["lp7", "LPH 7 Mitwirkung bei der Vergabe"],
  ["lp8", "LPH 8 Objektüberwachung (Bauüberwachung)"], ["lp9", "LPH 9 Objektbetreuung"],
];
const PLAN_COMMON: CatalogQuestion[] = [
  { key: "gross_area", label: "Wie groß ist das Vorhaben ungefähr (Brutto-Grundfläche)?", type: "number", unit: "m²", min: 0, max: 10000000,
    help: "Eine Schätzung genügt. Anbieter brauchen die Größe, um den Aufwand einzuschätzen." },
  { key: "planning_status", label: "Was liegt bereits vor?", type: "multi_choice",
    options: [["none", "Noch nichts"], ["sketch", "Skizzen oder Ideen"], ["plans", "Bestandspläne"], ["permit", "Baugenehmigung"], ["execution", "Ausführungspläne"]] },
  { key: "planning_notes", label: "Was ist sonst wichtig?", type: "textarea", help: "z. B. Denkmalschutz, Termine, besondere Nutzung, gewünschte Arbeitsweise (BIM)." },
];
const lphRules = (prefix: string, section: string, opts: Opt[]): CatalogRule[] =>
  opts.map(([v, l]) => ({ key: `${prefix}_${v}`, section, short: l, long: "Leistung gemäß HOAI bzw. Leistungsbeschreibung des Auftraggebers; Umfang im Angebot zu konkretisieren.", unit: "psch", qty: "1", when: has("phases", v) }));
const servicesRules = (section: string, opts: Opt[]): CatalogRule[] =>
  opts.map(([v, l]) => ({ key: v, section, short: l, long: "Leistung gemäß Beschreibung des Auftraggebers; Umfang im Angebot zu konkretisieren.", unit: "psch", qty: "1", when: has("services", v) }));

const TWP_LPH: Opt[] = LPH.filter(([v]) => ["lp1", "lp2", "lp3", "lp4", "lp5", "lp6"].includes(v));
const TGA_LPH: Opt[] = LPH;
const ENERGY: Opt[] = [["isfp", "Individueller Sanierungsfahrplan (iSFP)"], ["beg", "Fördermittelberatung und Antrag (BEG)"], ["geg", "Nachweis nach Gebäudeenergiegesetz (GEG)"],
  ["thermal_bridges", "Wärmebrückenberechnung"], ["sound", "Schallschutznachweis"], ["supervision", "Energetische Baubegleitung"], ["certificate", "Energieausweis"]];
const FIRE: Opt[] = [["concept", "Brandschutzkonzept / Brandschutznachweis"], ["review", "Prüfung bestehender Brandschutz"], ["site", "Fachbauleitung Brandschutz"], ["escape", "Flucht- und Rettungspläne"]];
const SURVEY: Opt[] = [["siteplan", "Amtlicher Lageplan"], ["stakeout", "Absteckung (Grob- und Feinabsteckung)"], ["asbuilt", "Gebäudeeinmessung"], ["inventory", "Bestandsaufmaß"]];
const SOIL: Opt[] = [["geo", "Baugrundgutachten"], ["infiltration", "Versickerungsgutachten"], ["contamination", "Altlasten- und Schadstoffuntersuchung"], ["building_materials", "Schadstoffkataster Gebäude (Asbest, PAK, KMF)"]];
const SIGEKO: Opt[] = [["plan", "SiGe-Plan und Unterlage für spätere Arbeiten (Planungsphase)"], ["execution", "Koordination während der Ausführung"]];
const SITE: Opt[] = [["supervision", "Objektüberwachung / Bauüberwachung"], ["specialist", "Fachbauleitung (z. B. TGA)"], ["owner_rep", "Bauherrenvertretung / Projektsteuerung"], ["acceptance", "Abnahmebegleitung und Mängelverfolgung"]];

const PLANNING: { key: string; name: string; trades: CatalogTrade[] } = {
  key: "planung", name: "Planung & Gutachten", trades: [
    { key: "architektur", name: "Architektur / Objektplanung", din: "700", keywords: ["Architekt", "Bauantrag", "Entwurf", "HOAI", "Genehmigungsplanung", "Planer"],
      description: "Objektplanung von der Grundlagenermittlung bis zur Bauüberwachung, einzeln nach Leistungsphasen.",
      questions: [
        { key: "phases", label: "Welche Leistungsphasen werden benötigt?", type: "multi_choice", required: true, help: "Leistungsphasen nach HOAI. Mehrfachauswahl möglich.", options: LPH },
        { key: "building_permit", label: "Ist ein Bauantrag nötig?", type: "single_choice", options: [["yes", "Ja"], ["no", "Nein"], ["unclear", "Noch unklar"]] },
        ...PLAN_COMMON,
      ], rules: lphRules("arch", "Objektplanung", LPH) },
    { key: "tragwerksplanung", name: "Tragwerksplanung / Statik", din: "700", keywords: ["Statik", "Statiker", "Tragwerk", "Standsicherheit", "Wanddurchbruch"],
      questions: [
        { key: "phases", label: "Welche Leistungen werden benötigt?", type: "multi_choice", required: true, options: TWP_LPH },
        { key: "structure_task", label: "Worum geht es?", type: "single_choice", options: [["new", "Neubau"], ["opening", "Wanddurchbruch / Deckenöffnung"], ["extension", "Anbau / Aufstockung"], ["assessment", "Begutachtung Bestand"]] },
        ...PLAN_COMMON,
      ], rules: lphRules("twp", "Tragwerksplanung", TWP_LPH) },
    { key: "tga-planung", name: "TGA-Planung (Heizung, Lüftung, Sanitär, Elektro)", din: "700", keywords: ["Haustechnik", "TGA", "Fachplaner", "Heizlast", "Lüftungsplanung", "Elektroplanung"],
      questions: [
        { key: "systems", label: "Welche Anlagen sollen geplant werden?", type: "multi_choice", required: true,
          options: [["heating", "Heizung / Wärmepumpe"], ["ventilation", "Lüftung / Klima"], ["sanitary", "Sanitär"], ["electrical", "Elektro"], ["pv", "Photovoltaik"]] },
        { key: "phases", label: "Welche Leistungsphasen werden benötigt?", type: "multi_choice", required: true, options: TGA_LPH },
        ...PLAN_COMMON,
      ], rules: lphRules("tga", "TGA-Planung", TGA_LPH) },
    { key: "energieberatung", name: "Bauphysik & Energieberatung", din: "700", keywords: ["Energieberater", "iSFP", "BEG", "GEG", "Wärmeschutz", "Schallschutz", "Energieausweis"],
      questions: [{ key: "services", label: "Welche Leistungen werden benötigt?", type: "multi_choice", required: true, options: ENERGY }, ...PLAN_COMMON],
      rules: servicesRules("Bauphysik und Energieberatung", ENERGY) },
    { key: "brandschutzplanung", name: "Brandschutzplanung", din: "700", keywords: ["Brandschutzkonzept", "Brandschutzgutachter", "Fluchtweg"],
      questions: [{ key: "services", label: "Welche Leistungen werden benötigt?", type: "multi_choice", required: true, options: FIRE }, ...PLAN_COMMON],
      rules: servicesRules("Brandschutz", FIRE) },
    { key: "vermessung", name: "Vermessung", din: "700", keywords: ["Vermesser", "Lageplan", "Absteckung", "Einmessung", "Aufmaß"],
      questions: [{ key: "services", label: "Welche Leistungen werden benötigt?", type: "multi_choice", required: true, options: SURVEY }, ...PLAN_COMMON],
      rules: servicesRules("Vermessung", SURVEY) },
    { key: "bodengutachten", name: "Boden- und Schadstoffgutachten", din: "700", keywords: ["Baugrund", "Bodengutachten", "Geotechnik", "Altlasten", "Asbestgutachten"],
      questions: [{ key: "services", label: "Welche Gutachten werden benötigt?", type: "multi_choice", required: true, options: SOIL }, ...PLAN_COMMON],
      rules: servicesRules("Gutachten", SOIL) },
    { key: "sigeko", name: "SiGeKo (Sicherheits- und Gesundheitsschutzkoordination)", din: "700", keywords: ["SiGeKo", "Baustellenverordnung", "SiGe-Plan", "Arbeitsschutz"],
      questions: [{ key: "services", label: "Welche Leistungen werden benötigt?", type: "multi_choice", required: true, options: SIGEKO },
        { key: "workers", label: "Arbeiten Beschäftigte mehrerer Arbeitgeber gleichzeitig auf der Baustelle?", type: "single_choice", options: YESNO, help: "Dann ist nach Baustellenverordnung ein Koordinator zu bestellen." },
        ...PLAN_COMMON],
      rules: servicesRules("Sicherheits- und Gesundheitsschutzkoordination", SIGEKO) },
    { key: "bauleitung", name: "Bauleitung & Projektsteuerung", din: "700", keywords: ["Bauleiter", "Bauüberwachung", "Projektsteuerung", "Bauherrenvertretung"],
      questions: [{ key: "services", label: "Welche Leistungen werden benötigt?", type: "multi_choice", required: true, options: SITE },
        { key: "duration_months", label: "Wie lange dauert die Bauphase ungefähr?", type: "number", unit: "Monate", min: 0, max: 120 }, ...PLAN_COMMON],
      rules: servicesRules("Bauleitung und Projektsteuerung", SITE) },
  ],
};
TRADE_CATEGORIES.push(PLANNING);

/**
 * Fertige Pakete für typische Vorhaben: mehrere Leistungen auf einmal wählen.
 * Wird in die Tabelle trade_packages geschrieben; Änderungen erfolgen dort, nicht im Frontend.
 */
export const TRADE_PACKAGES: { key: string; name: string; description: string; trades: string[] }[] = [
  { key: "badsanierung", name: "Badsanierung", description: "Rückbau, Sanitär, Elektro, Fliesen, Trockenbau, Maler", trades: ["abbruch", "sanitaer", "elektro", "fliesen", "trockenbau", "maler"] },
  { key: "dachgeschossausbau", name: "Dachgeschossausbau", description: "Dämmung, Trockenbau, Elektro, Fenster, Boden, Maler", trades: ["waermedaemmung", "trockenbau", "elektro", "fensterbau", "bodenbelag", "maler"] },
  { key: "wohnung-sanieren", name: "Wohnung sanieren", description: "Elektro, Sanitär, Trockenbau, Boden, Maler", trades: ["elektro", "sanitaer", "trockenbau", "bodenbelag", "maler"] },
  { key: "rohbau-komplett", name: "Rohbau komplett", description: "Erdarbeiten, Rohbau, Gerüst, Zimmerer, Dach", trades: ["erdarbeiten", "rohbau", "geruestbau", "zimmerer", "dachdecker"] },
  { key: "energetische-sanierung", name: "Energetische Sanierung", description: "Energieberatung, Dämmung, Fenster, Heizung, Photovoltaik", trades: ["energieberatung", "waermedaemmung", "fensterbau", "heizung", "photovoltaik"] },
  { key: "planung-neubau", name: "Planung Neubau", description: "Architektur, Statik, TGA, Bauphysik, Vermessung, Bodengutachten, SiGeKo", trades: ["architektur", "tragwerksplanung", "tga-planung", "energieberatung", "vermessung", "bodengutachten", "sigeko"] },
  { key: "planung-umbau", name: "Planung Umbau / Sanierung", description: "Architektur, Statik, Brandschutz, Schadstoffgutachten", trades: ["architektur", "tragwerksplanung", "brandschutzplanung", "bodengutachten"] },
];

/** Generischer Fragenkatalog für Gewerke ohne eigenen Katalog. */
export const GENERIC_QUESTIONS: CatalogQuestion[] = [
  { key: "scope_text", label: "Beschreiben Sie die gewünschte Leistung", type: "textarea", required: true, help: "Was soll gemacht werden, in welchem Umfang, mit welchen Besonderheiten?" },
  { key: "quantity", label: "Ungefähre Menge", type: "number", min: 0 },
  { key: "quantity_unit", label: "Einheit der Menge", type: "single_choice", options: [["m2", "m²"], ["m", "m"], ["m3", "m³"], ["stk", "Stück"], ["psch", "Pauschal"]] },
  MATERIAL,
  PLANS,
];

export const DIN276: [code: string, name: string, parent?: string][] = [
  ["100", "Grundstück"], ["200", "Vorbereitende Maßnahmen"], ["210", "Herrichten", "200"],
  ["300", "Bauwerk – Baukonstruktionen"], ["310", "Baugrube/Erdbau", "300"], ["320", "Gründung, Unterbau", "300"],
  ["330", "Außenwände/Vertikale Baukonstruktionen, außen", "300"], ["334", "Außenwandöffnungen", "330"], ["335", "Außenwandbekleidungen, außen", "330"],
  ["339", "Sonstiges zur KG 330", "330"], ["340", "Innenwände/Vertikale Baukonstruktionen, innen", "300"], ["342", "Nichttragende Innenwände", "340"],
  ["344", "Innenwandöffnungen", "340"], ["345", "Innenwandbekleidungen", "340"], ["350", "Decken/Horizontale Baukonstruktionen", "300"],
  ["352", "Deckenbeläge", "350"], ["353", "Deckenbekleidungen", "350"], ["360", "Dächer", "300"], ["363", "Dachbeläge", "360"],
  ["390", "Sonstige Maßnahmen für Baukonstruktionen", "300"],
  ["400", "Bauwerk – Technische Anlagen"], ["410", "Abwasser-, Wasser-, Gasanlagen", "400"], ["420", "Wärmeversorgungsanlagen", "400"],
  ["430", "Raumlufttechnische Anlagen", "400"], ["440", "Elektrische Anlagen", "400"], ["460", "Förderanlagen", "400"], ["470", "Nutzungsspezifische Anlagen", "400"],
  ["500", "Außenanlagen und Freiflächen"], ["570", "Vegetationsflächen", "500"],
  ["700", "Baunebenkosten"],
];

/** Grobe Koordinaten je PLZ-Leitbereich (zweistellig) für die Umkreissuche ohne externen Geocoder.
 *  Genauigkeit ca. ±25 km. Produktion: Geocoding-Dienst anbinden (siehe docs/ARCHITECTURE.md). */
export const PLZ2_CENTROIDS: Record<string, [number, number]> = {
  "01": [51.05, 13.74], "04": [51.34, 12.37], "10": [52.52, 13.40], "12": [52.45, 13.45], "13": [52.57, 13.30], "14": [52.40, 13.06],
  "20": [53.55, 10.00], "22": [53.58, 10.05], "28": [53.08, 8.80], "30": [52.37, 9.73], "33": [51.95, 8.53], "34": [51.31, 9.48],
  "40": [51.23, 6.78], "41": [51.19, 6.44], "42": [51.26, 7.15], "44": [51.51, 7.47], "45": [51.45, 7.01], "46": [51.55, 6.90],
  "47": [51.43, 6.76], "48": [51.96, 7.63], "50": [50.94, 6.96], "51": [50.95, 7.10], "52": [50.78, 6.08], "53": [50.73, 7.10],
  "55": [50.00, 8.27], "60": [50.11, 8.68], "65": [50.08, 8.24], "68": [49.49, 8.47], "70": [48.78, 9.18], "76": [49.01, 8.40],
  "80": [48.14, 11.58], "81": [48.12, 11.60], "85": [48.35, 11.55], "86": [48.37, 10.90], "90": [49.45, 11.08], "93": [49.01, 12.10],
  "97": [49.79, 9.95], "99": [50.98, 11.03],
};

export function centroidForPostalCode(plz: string | null | undefined): [number, number] | null {
  if (!plz) return null;
  return PLZ2_CENTROIDS[plz.slice(0, 2)] ?? null;
}
