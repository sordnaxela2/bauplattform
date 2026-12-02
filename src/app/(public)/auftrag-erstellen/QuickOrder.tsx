"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { BadgeCheck, Check, ChevronLeft, ChevronRight, FileText, Layers, MapPin, Search, ShieldCheck, Sparkles, Star, Trash2, Upload, Users } from "lucide-react";
import { publicQuestionnaireAction, publicSuggestTradesAction, submitQuickOrderAction, publicMatchPreviewAction, publicBoqPreviewAction, publicPrefillAction } from "@/app/actions/quickOrder";
import { visibleQuestions, UNKNOWN, type Question } from "@/modules/questionnaire/engine";
import { Alert, Badge, Button, Field, Input, Select, Textarea } from "@/components/ui";
import { cn } from "@/lib/utils";

type Trade = { id: string; key: string; name: string; parentId: string | null; categoryId: string; keywords: string[]; hasQuestionnaire: boolean };
type QN = { questions: Question[]; generic: boolean };
type Props = {
  categories: { id: string; name: string }[];
  trades: Trade[];
  projectKinds: [string, string, string][];
  propertyTypes: [string, string][];
  initialTradeKey: string | null;
  initialText: string;
  direct: { slug: string; name: string; city: string | null; tradeIds: string[] } | null;
  session: { name: string; org: string; canOrder: boolean } | null;
  aiEnabled: boolean;
};

type State = {
  v: 1;
  screen: string;
  tradeIds: string[];
  multi: boolean;
  extrasAsked: boolean;
  answers: Record<string, Record<string, unknown>>;
  sources: Record<string, Record<string, string>>;
  postalCode: string; city: string; street: string;
  propertyType: string; projectKind: string;
  timing: string; startDate: string; budget: string;
  wantsFiles: "" | "yes" | "no";
  title: string; description: string;
  customerType: "" | "privat" | "gewerblich"; clientType: string;
  bidDeadline: string; standardTerms: boolean; publication: "public" | "invited"; inviteRecommended: boolean;
  directOrgSlug: string;
  inviteOrgIds: string[]; picksInit: boolean;
};
type Match = { id: string; slug: string; name: string; city: string | null; verified: boolean; isDemo: boolean; score: number; distanceKm: number | null; trades: string[]; rating: number | null; reviewCount: number };

const STORAGE = "bp-auftrag-entwurf-v1";
const addDays = (d: number) => { const x = new Date(); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10); };
const fresh = (direct: string): State => ({
  v: 1, screen: "start", tradeIds: [], multi: false, extrasAsked: false, answers: {}, sources: {},
  postalCode: "", city: "", street: "", propertyType: "", projectKind: "", timing: "", startDate: "", budget: "", wantsFiles: "",
  title: "", description: "", customerType: "", clientType: "", bidDeadline: addDays(14), standardTerms: true, publication: "invited", inviteRecommended: false,
  directOrgSlug: direct, inviteOrgIds: [], picksInit: false,
});

const TIMING: [string, string, string][] = [
  ["dringend", "So schnell wie möglich", "Dringend, z. B. Schaden"], ["2wochen", "Innerhalb von 2 Wochen", ""], ["1monat", "Innerhalb eines Monats", ""],
  ["3monate", "In 1 bis 3 Monaten", ""], ["flexibel", "Flexibel / nach Absprache", ""], ["datum", "Zu einem Wunschtermin", "Datum angeben"],
];
const CLIENT_TYPES: [string, string][] = [["bautraeger", "Bauträger"], ["projektentwickler", "Projektentwickler"], ["bestandshalter", "Bestandshalter / Hausverwaltung"], ["generalunternehmer", "Generalunternehmer"], ["architekt", "Architekt / Planer"], ["sonstige", "Sonstiges Unternehmen"]];
const KIND_SUBSET = ["sanierung", "modernisierung", "instandhaltung", "umbau", "neubau", "erweiterung", "energetisch", "kernsanierung", "sonstiges"];

const isAnswered = (v: unknown) => v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0);

export function QuickOrder(p: Props) {
  const tradeById = useMemo(() => new Map(p.trades.map((t) => [t.id, t])), [p.trades]);
  const [s, setS] = useState<State>(() => fresh(p.direct?.slug ?? ""));
  const [loaded, setLoaded] = useState(false);
  const [resumed, setResumed] = useState(false);
  const [qns, setQns] = useState<Record<string, QN>>({});
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const topRef = useRef<HTMLDivElement>(null);

  // Wiederherstellen bzw. Einstieg über ?gewerk= / Direktanfrage
  useEffect(() => {
    let st = fresh(p.direct?.slug ?? "");
    try {
      const raw = localStorage.getItem(STORAGE);
      const saved = raw ? (JSON.parse(raw) as State) : null;
      const initTrade = p.initialTradeKey ? p.trades.find((t) => t.key === p.initialTradeKey) : null;
      const sameEntry = saved && saved.v === 1 && (saved.directOrgSlug ?? "") === (p.direct?.slug ?? "") && (!initTrade || saved.tradeIds[0] === initTrade.id) && !p.initialText;
      if (saved && sameEntry && saved.tradeIds.length) { st = { ...st, ...saved }; setResumed(saved.screen !== "start"); }
      else if (initTrade) st = { ...st, tradeIds: [initTrade.id], screen: "plz" };
    } catch { /* defekter Speicher → neu beginnen */ }
    setS(st); setLoaded(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { if (loaded) localStorage.setItem(STORAGE, JSON.stringify(s)); }, [s, loaded]);

  // Fragenkataloge nachladen
  useEffect(() => {
    for (const tid of s.tradeIds) {
      if (qns[tid]) continue;
      void publicQuestionnaireAction(tid).then((r) => { if (r.ok) setQns((m) => ({ ...m, [tid]: r.data })); else setError(r.error); });
    }
  }, [s.tradeIds, qns]);

  const set = (patch: Partial<State>) => setS((x) => ({ ...x, ...patch }));

  // Passende Betriebe live ermitteln, sobald Leistung und PLZ feststehen
  const [matches, setMatches] = useState<{ total: number; list: Match[] } | null>(null);
  const matchKey = `${s.tradeIds.join(",")}|${s.postalCode}`;
  useEffect(() => {
    if (!s.tradeIds.length || !/^\d{5}$/.test(s.postalCode) || p.direct) { setMatches(null); return; }
    const t = setTimeout(() => { void publicMatchPreviewAction({ tradeIds: s.tradeIds, postalCode: s.postalCode }).then((r) => { if (r.ok) setMatches(r.data); }); }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchKey]);
  const primary = s.tradeIds[0] ? tradeById.get(s.tradeIds[0]) : undefined;

  // Weitere Leistungen: andere Hauptgewerke derselben Kategorie (datengetrieben), bevorzugt mit eigenem Fragenkatalog
  const related = useMemo(() => {
    if (!primary || p.direct) return [];
    const catId = primary.categoryId;
    return p.trades.filter((t) => !t.parentId && t.categoryId === catId && !s.tradeIds.includes(t.id) && t.id !== (primary.parentId ?? ""))
      .sort((a, b) => Number(b.hasQuestionnaire) - Number(a.hasQuestionnaire)).slice(0, 5);
  }, [primary, p.trades, p.direct, s.tradeIds]);

  // ------------------------------------------------------------------ Bildschirmfolge (dynamisch)
  const screens = useMemo(() => {
    const out: { id: string; group: string }[] = [];
    if (!s.tradeIds.length) return [{ id: "start", group: "Leistung" }];
    out.push({ id: "start", group: "Leistung" }, { id: "plz", group: "Ort" }, { id: "objekt", group: "Objekt" }, { id: "vorhaben", group: "Objekt" });
    const pushQuestions = (tid: string) => {
      const qn = qns[tid];
      if (!qn) { out.push({ id: `wait:${tid}`, group: "Details" }); return; }
      for (const q of visibleQuestions(qn.questions, s.answers[tid] ?? {})) out.push({ id: `q:${tid}:${q.key}`, group: "Details" });
    };
    const base = s.extrasAsked ? s.tradeIds.slice(0, s.tradeIds.length) : s.tradeIds;
    if (s.multi || p.direct) base.forEach(pushQuestions);
    else {
      pushQuestions(base[0]);
      if (related.length || s.tradeIds.length > 1) out.push({ id: "weitere", group: "Details" });
      base.slice(1).forEach(pushQuestions);
    }
    out.push({ id: "zeit", group: "Termin" }, { id: "budget", group: "Termin" }, { id: "dateien", group: "Unterlagen" }, { id: "beschreibung", group: "Beschreibung" });
    out.push({ id: "kunde", group: "Kontakt" }, { id: "pruefen", group: "Prüfen" }, { id: "konto", group: "Kontakt" });
    return out;
  }, [s.tradeIds, s.multi, s.answers, s.extrasAsked, qns, related.length, p.direct]);

  const idx = Math.max(0, screens.findIndex((x) => x.id === s.screen));
  const cur = screens[idx] ?? screens[0];
  const pct = Math.round((idx / Math.max(1, screens.length - 1)) * 100);
  const go = (id: string) => { setError(null); set({ screen: id }); topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); };
  const next = () => {
    // Weiter auf einer KI-vorbelegten Frage = Nutzer hat den Vorschlag geprüft und bestätigt
    if (cur.id.startsWith("q:")) {
      const [, tid, key] = cur.id.split(":");
      if (s.sources[tid]?.[key] === "ai_suggested") setS((x) => ({ ...x, sources: { ...x.sources, [tid]: { ...x.sources[tid], [key]: "confirmed" } } }));
    }
    const n = screens[idx + 1]; if (n) go(n.id);
  };
  const back = () => { const b = screens[idx - 1]; if (b) go(b.id); };

  // Wenn der aktuelle Bildschirm durch geänderte Antworten wegfällt (Bedingungen), zum nächsten sinnvollen springen
  useEffect(() => {
    if (!loaded) return;
    if (!screens.some((x) => x.id === s.screen)) {
      const waitFor = s.screen.startsWith("q:") ? s.screen.split(":")[1] : null;
      if (waitFor && !qns[waitFor]) return;
      set({ screen: screens.find((x) => x.id.startsWith("q:") || x.id.startsWith("wait:"))?.id ?? screens[Math.min(screens.length - 1, 1)].id });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screens, loaded]);

  const restart = () => { localStorage.removeItem(STORAGE); setFiles([]); setResumed(false); setS(fresh(p.direct?.slug ?? "")); };

  if (!loaded) return <div className="mx-auto max-w-3xl px-4 py-16 text-sm text-ink-3">Wird geladen …</div>;

  // Der Gewerkname steht später ohnehin vor dem Titel („Trockenbau – …“), daher hier Objekt und Ort
  const where = s.city ? ` in ${s.city}` : s.postalCode ? ` in ${s.postalCode}` : "";
  const titleSuggestion = primary ? `${p.propertyTypes.find((x) => x[0] === s.propertyType)?.[1] ?? "Objekt"}${where}` : "";

  return (
    <div ref={topRef} className="mx-auto grid max-w-6xl gap-8 px-4 py-8 md:py-12 lg:grid-cols-[1fr_300px]">
      <div className="min-w-0">
        {p.direct && <div className="mb-4"><Alert tone="info" title={`Direktanfrage an ${p.direct.name}`}>Ihre Anfrage geht nur an diesen Betrieb{p.direct.city ? ` (${p.direct.city})` : ""}. Er erhält eine Einladung zur Angebotsabgabe.</Alert></div>}
        {resumed && cur.id !== "start" && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface px-3 py-2 text-sm">
            <span>Willkommen zurück. Wir haben Ihre bisherigen Angaben auf diesem Gerät gespeichert.</span>
            <button type="button" onClick={restart} className="text-brand hover:underline">Neu beginnen</button>
          </div>
        )}
        {s.tradeIds.length > 0 && (
          <div className="mb-6">
            <div className="flex items-center justify-between text-xs text-ink-3"><span>{cur.group}{primary ? ` · ${s.tradeIds.map((t) => tradeById.get(t)?.name).join(", ")}` : ""}</span><span>{pct} %</span></div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-subtle"><div className="h-full rounded-full bg-brand transition-all" style={{ width: `${Math.max(4, pct)}%` }} /></div>
          </div>
        )}

        <div className="min-h-[320px]">
          {cur.id === "start" && <StartScreen p={p} s={s} set={set} onPicked={(ids, multi) => { set({ tradeIds: ids, multi, extrasAsked: false, screen: "plz" }); }} />}
          {cur.id === "plz" && <PlzScreen s={s} set={set} onNext={next} />}
          {cur.id === "objekt" && (
            <Screen title="Um welche Immobilie geht es?">
              <Tiles options={p.propertyTypes.map(([k, l]) => [k, l, ""])} value={s.propertyType} onPick={(v) => { set({ propertyType: v }); setTimeout(next, 120); }} cols="sm:grid-cols-3" />
            </Screen>
          )}
          {cur.id === "vorhaben" && (
            <Screen title="Was trifft auf Ihr Vorhaben zu?" sub="Damit wir die richtigen Folgefragen stellen.">
              <Tiles options={p.projectKinds.filter((k) => KIND_SUBSET.includes(k[0]))} value={s.projectKind} onPick={(v) => { set({ projectKind: v }); setTimeout(next, 120); }} cols="sm:grid-cols-3" />
            </Screen>
          )}
          {cur.id.startsWith("wait:") && <Screen title="Fragen werden geladen …"><p className="text-sm text-ink-3">Einen Moment bitte.</p></Screen>}
          {cur.id.startsWith("q:") && (() => {
            const [, tid, key] = cur.id.split(":");
            const q = qns[tid]?.questions.find((x) => x.key === key);
            if (!q) return null;
            const ans = s.answers[tid] ?? {};
            const setAns = (v: unknown) => {
              const a = { ...ans };
              if (v === undefined || v === "") delete a[key]; else a[key] = v;
              const src = { ...(s.sources[tid] ?? {}) };
              if (v === UNKNOWN) src[key] = "unknown"; else if (v === undefined) delete src[key]; else if (src[key] !== "estimated") src[key] = "confirmed";
              set({ answers: { ...s.answers, [tid]: a }, sources: { ...s.sources, [tid]: src } });
            };
            const setEstimated = (on: boolean) => set({ sources: { ...s.sources, [tid]: { ...(s.sources[tid] ?? {}), [key]: on ? "estimated" : "confirmed" } } });
            return <QuestionScreen key={cur.id} aiSuggested={s.sources[tid]?.[key] === "ai_suggested" && isAnswered(ans[key])} q={q} tradeName={s.tradeIds.length > 1 ? tradeById.get(tid)?.name : undefined} generic={qns[tid].generic} value={ans[key]} estimated={s.sources[tid]?.[key] === "estimated"}
              onChange={setAns} onEstimated={setEstimated} onNext={next} />;
          })()}
          {cur.id === "weitere" && (
            <Screen title="Sollen weitere Arbeiten gleich mit ausgeschrieben werden?" sub="Optional. Für jede gewählte Leistung stellen wir ein paar kurze Fragen; jede wird als eigene Ausschreibung an passende Betriebe gesendet.">
              <div className="grid gap-2 sm:grid-cols-2">
                {[...s.tradeIds.slice(1).map((id) => tradeById.get(id)!), ...related].filter(Boolean).map((t) => {
                  const on = s.tradeIds.includes(t.id);
                  return (
                    <label key={t.id} className={cn("flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm", on ? "border-brand bg-brand-soft" : "border-border bg-surface hover:border-border-strong")}>
                      <input type="checkbox" checked={on} onChange={() => set({ tradeIds: on ? s.tradeIds.filter((x) => x !== t.id) : [...s.tradeIds, t.id], extrasAsked: true })} />
                      <span className="font-medium">{t.name}</span>
                    </label>
                  );
                })}
              </div>
            </Screen>
          )}
          {cur.id === "zeit" && (
            <Screen title="Wann sollen die Arbeiten beginnen?">
              <Tiles options={TIMING} value={s.timing} onPick={(v) => { set({ timing: v }); if (v !== "datum") setTimeout(next, 120); }} cols="sm:grid-cols-2" />
              {s.timing === "datum" && <div className="mt-4 max-w-xs"><Field label="Wunschtermin für den Beginn"><Input type="date" min={addDays(1)} value={s.startDate} onChange={(e) => set({ startDate: e.target.value })} /></Field></div>}
            </Screen>
          )}
          {cur.id === "budget" && (
            <Screen title="Haben Sie ein Budget eingeplant?" sub="Optional. Das Budget wird Anbietern nicht angezeigt; es hilft Ihnen später beim Vergleich der Angebote.">
              <div className="flex max-w-sm items-center gap-2"><Input inputMode="decimal" placeholder="z. B. 8.000" value={s.budget} onChange={(e) => set({ budget: e.target.value.replace(/[^\d.,]/g, "") })} aria-label="Budget in Euro" /><span className="text-sm text-ink-2">€ netto</span></div>
            </Screen>
          )}
          {cur.id === "dateien" && <FilesScreen s={s} set={set} files={files} setFiles={setFiles} />}
          {cur.id === "beschreibung" && (
            <Screen title="Beschreiben Sie Ihren Auftrag" sub="Ein klarer Titel und ein paar Sätze zu Besonderheiten (Zugang, Parken, Etage, Zustand) führen zu besseren Angeboten.">
              <div className="space-y-4">
                <Field label="Titel" required hint={!s.title && titleSuggestion ? <>Vorschlag: <button type="button" className="text-brand hover:underline" onClick={() => set({ title: titleSuggestion })}>{titleSuggestion}</button></> : undefined}>
                  <Input value={s.title} maxLength={140} onChange={(e) => set({ title: e.target.value })} placeholder={titleSuggestion || "z. B. Trennwände im Büro einziehen"} />
                </Field>
                <Field label="Weitere Angaben" hint="optional"><Textarea rows={6} maxLength={5000} value={s.description} onChange={(e) => set({ description: e.target.value })} placeholder="z. B. Altbau, 2. OG ohne Aufzug, Arbeiten nur werktags ab 8 Uhr möglich." /></Field>
              </div>
            </Screen>
          )}
          {cur.id === "kunde" && (
            <Screen title="Für wen wird der Auftrag vergeben?">
              <Tiles options={[["privat", "Privat", "Für mich bzw. meine eigene Immobilie"], ["gewerblich", "Gewerblich", "Für ein Unternehmen, z. B. Bauträger oder Hausverwaltung"]]} value={s.customerType}
                onPick={(v) => { set({ customerType: v as State["customerType"] }); if (v === "privat") setTimeout(next, 120); }} cols="sm:grid-cols-2" />
              {s.customerType === "gewerblich" && (
                <div className="mt-4 max-w-sm"><Field label="Art des Unternehmens"><Select value={s.clientType} onChange={(e) => set({ clientType: e.target.value })}><option value="">Bitte wählen …</option>{CLIENT_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field></div>
              )}
            </Screen>
          )}
          {cur.id === "pruefen" && <ReviewScreen p={p} s={s} set={set} qns={qns} tradeById={tradeById} files={files} screens={screens} go={go} matches={matches} />}
          {cur.id === "konto" && <AccountScreen p={p} s={s} files={files} error={error} setError={setError} onDone={() => localStorage.removeItem(STORAGE)} />}
        </div>

        {cur.id !== "start" && (
          <div className="mt-8 flex items-center justify-between border-t border-border pt-4">
            <Button variant="secondary" onClick={back}><ChevronLeft className="h-4 w-4" /> Zurück</Button>
            {cur.id !== "konto" && <NextButton s={s} cur={cur.id} qns={qns} onNext={next} />}
          </div>
        )}
        {error && cur.id !== "konto" && <p role="alert" className="mt-3 text-sm text-bad">{error}</p>}
      </div>

      <aside className="space-y-4 text-sm lg:pt-10">
        <div className="rounded-lg border border-border bg-surface p-4">
          <div className="font-medium">So geht es weiter</div>
          <ol className="mt-3 space-y-3 text-ink-2">
            <li className="flex gap-2"><Num n={1} />Auftrag in wenigen Minuten beschreiben – ohne Anmeldung.</li>
            <li className="flex gap-2"><Num n={2} />Erst am Ende Zugang anlegen oder anmelden.</li>
            <li className="flex gap-2"><Num n={3} />Passende Betriebe erhalten Ihre Anfrage samt Leistungsverzeichnis und geben vergleichbare Angebote ab.</li>
          </ol>
        </div>
        {matches && (
          <div className="rounded-lg border border-border bg-surface p-4">
            <div className="flex items-center gap-2 font-medium"><Users className="h-4 w-4 text-brand" />{matches.total ? `${matches.total} passende${matches.total === 1 ? "r" : ""} Betrieb${matches.total === 1 ? "" : "e"} in Ihrer Region` : "Noch kein passender Betrieb in Ihrer Region"}</div>
            {matches.total > 0 ? (
              <ul className="mt-2 space-y-1 text-ink-2">{matches.list.slice(0, 3).map((m) => <li key={m.id} className="flex justify-between gap-2"><span className="truncate">{m.name}</span>{m.distanceKm != null && <span className="shrink-0 text-xs text-ink-3">{m.distanceKm} km</span>}</li>)}</ul>
            ) : <p className="mt-2 text-ink-2">Ihre Anfrage wird öffentlich ausgeschrieben, damit sich Betriebe melden können.</p>}
            {matches.total > 0 && <p className="mt-2 text-xs text-ink-3">Vor dem Absenden wählen Sie, welche Betriebe Ihre Anfrage erhalten.</p>}
          </div>
        )}
        <div className="rounded-lg border border-border bg-surface p-4 text-ink-2">
          <div className="flex items-center gap-2 font-medium text-ink"><ShieldCheck className="h-4 w-4 text-ok" /> Kostenlos und unverbindlich</div>
          <p className="mt-2">Ihre genaue Adresse und Ihre Kontaktdaten sehen Betriebe erst, wenn Sie es freigeben. Bis zum Absenden bleiben alle Angaben nur in Ihrem Browser.</p>
        </div>
        {s.tradeIds.length > 0 && <button type="button" onClick={restart} className="text-xs text-ink-3 hover:text-ink">Angaben verwerfen und neu beginnen</button>}
      </aside>
    </div>
  );
}

const Num = ({ n }: { n: number }) => <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand-soft text-[11px] font-semibold text-brand">{n}</span>;

function Screen({ title, sub, children }: { title: string; sub?: React.ReactNode; children: React.ReactNode }) {
  return <div><h1 className="text-xl font-semibold leading-snug md:text-2xl">{title}</h1>{sub && <p className="mt-1.5 text-sm text-ink-2">{sub}</p>}<div className="mt-6">{children}</div></div>;
}

function Tiles({ options, value, onPick, multi, cols = "sm:grid-cols-2" }: { options: [string, string, string][]; value: string | string[]; onPick: (v: string) => void; multi?: boolean; cols?: string }) {
  return (
    <div className={cn("grid gap-2", cols)}>
      {options.map(([k, l, d]) => {
        const on = Array.isArray(value) ? value.includes(k) : value === k;
        return (
          <button key={k} type="button" onClick={() => onPick(k)} aria-pressed={on}
            className={cn("flex items-start gap-3 rounded-lg border p-3.5 text-left transition", on ? "border-brand bg-brand-soft ring-1 ring-brand" : "border-border bg-surface hover:border-border-strong")}>
            {multi && <span className={cn("mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded border", on ? "border-brand bg-brand text-white" : "border-border-strong")}>{on && <Check className="h-3 w-3" />}</span>}
            <span><span className="block text-sm font-medium">{l}</span>{d && <span className="mt-0.5 block text-xs text-ink-2">{d}</span>}</span>
          </button>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------ Einstieg: Leistung finden
function StartScreen({ p, s, set, onPicked }: { p: Props; s: State; set: (x: Partial<State>) => void; onPicked: (ids: string[], multi: boolean) => void }) {
  const [tab, setTab] = useState<"suche" | "beschreiben" | "mehrere">(p.initialText ? "beschreiben" : "suche");
  const [q, setQ] = useState("");
  const [text, setText] = useState(p.initialText);
  const [sugg, setSugg] = useState<{ trades: { id: string; name: string; reason: string }[]; hints: string[]; projectKind: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [multiSel, setMultiSel] = useState<string[]>(s.multi ? s.tradeIds : []);
  const pool = p.direct ? p.trades.filter((t) => p.direct!.tradeIds.includes(t.id) || (t.parentId && p.direct!.tradeIds.includes(t.parentId))) : p.trades;
  const needle = q.trim().toLowerCase();
  const hits = needle.length >= 2 ? pool.filter((t) => t.name.toLowerCase().includes(needle) || t.keywords.some((k) => k.toLowerCase().includes(needle))).slice(0, 8) : [];
  const parentName = (t: Trade) => (t.parentId ? p.trades.find((x) => x.id === t.parentId)?.name : null);
  const popularKeys = ["maler", "trockenbau", "fliesen", "elektro", "sanitaer", "bodenbelag", "dachdecker", "fensterbau", "abbruch-entkernung", "galabau", "heizung", "parkett"];
  const popular = p.direct ? pool.filter((t) => !t.parentId) : popularKeys.map((k) => p.trades.find((t) => t.key === k)).filter((t): t is Trade => !!t);

  // Beschreibung → Fragen vorbelegen (als Vorschlag), dann in die Strecke
  const prefillAndGo = async (desc: string, ids: string[], projectKind: string | null, extra: Partial<State> = {}) => {
    setBusy(true); setErr(null);
    const r = await publicPrefillAction(desc, ids);
    setBusy(false);
    const patch: Partial<State> = { description: desc.slice(0, 5000), ...(projectKind ? { projectKind } : {}) };
    if (r.ok) {
      const d = r.data;
      patch.answers = d.answers;
      patch.sources = Object.fromEntries(Object.entries(d.answers).map(([tid, a]) => [tid, Object.fromEntries(Object.keys(a).map((k) => [k, "ai_suggested"]))]));
      if (d.postalCode) patch.postalCode = d.postalCode;
      if (d.city) patch.city = d.city;
      if (d.propertyType) patch.propertyType = d.propertyType;
      if (d.timing) patch.timing = d.timing;
      if (d.budget) patch.budget = d.budget;
    }
    set({ ...patch, ...extra });
    onPicked(ids, ids.length > 1);
  };
  const describe = async () => {
    setBusy(true); setErr(null);
    const r = await publicSuggestTradesAction(text);
    setBusy(false);
    if (!r.ok) return setErr(r.error);
    const usable = p.direct ? r.data.trades.filter((t) => pool.some((x) => x.id === t.id)) : r.data.trades;
    setSugg({ ...r.data, trades: usable });
    setMultiSel(usable.map((t) => t.id));
  };

  return (
    <div>
      <h1 className="text-2xl font-semibold leading-tight md:text-3xl">{p.direct ? `Was soll ${p.direct.name} für Sie erledigen?` : "Um welchen Auftrag handelt es sich?"}</h1>
      <p className="mt-2 text-sm text-ink-2">Kostenlos und unverbindlich. Registrieren müssen Sie sich erst ganz am Ende.</p>
      <div className="mt-6 flex flex-wrap gap-1 border-b border-border text-sm">
        {([["suche", "Leistung suchen", Search], ["beschreiben", "Mit KI beschreiben", Sparkles], ["mehrere", "Mehrere Gewerke / Projekt", Layers]] as const).map(([k, l, I]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={cn("-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2", tab === k ? "border-brand font-medium text-brand" : "border-transparent text-ink-2 hover:text-ink")}><I className="h-4 w-4" />{l}</button>
        ))}
      </div>

      {tab === "suche" && (
        <div className="mt-5">
          <div className="flex items-center gap-2 rounded-lg border border-border-strong bg-surface px-3 shadow-sm focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/15">
            <Search className="h-4 w-4 text-ink-3" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="z. B. Wand streichen, Bad fliesen, Trockenbauwand, Steckdosen"
              className="h-12 w-full bg-transparent text-[15px] outline-none placeholder:text-ink-3" aria-label="Leistung suchen"
              onKeyDown={(e) => { if (e.key === "Enter" && hits[0]) onPicked([hits[0].id], false); }} />
          </div>
          {needle.length >= 2 && (
            <ul className="mt-2 overflow-hidden rounded-lg border border-border bg-surface">
              {hits.map((t) => (
                <li key={t.id}><button type="button" onClick={() => onPicked([t.id], false)} className="flex w-full items-center justify-between px-3 py-2.5 text-left text-sm hover:bg-subtle">
                  <span>{t.name}{parentName(t) && <span className="ml-2 text-xs text-ink-3">{parentName(t)}</span>}</span><ChevronRight className="h-4 w-4 text-ink-3" />
                </button></li>
              ))}
              {!hits.length && <li className="px-3 py-2.5 text-sm text-ink-2">Keine passende Leistung gefunden. <button type="button" className="text-brand hover:underline" onClick={() => { setText(q); setTab("beschreiben"); }}>Vorhaben frei beschreiben →</button></li>}
            </ul>
          )}
          <h2 className="mb-2 mt-7 text-sm font-semibold">{p.direct ? "Leistungen dieses Betriebs" : "Häufig gesucht"}</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
            {popular.map((t) => <button key={t.id} type="button" onClick={() => onPicked([t.id], false)} className="rounded-lg border border-border bg-surface px-3 py-3 text-left text-sm font-medium hover:border-brand hover:text-brand">{t.name}</button>)}
          </div>
          {!p.direct && (
            <details className="mt-6 text-sm">
              <summary className="cursor-pointer text-ink-2 hover:text-ink">Alle Leistungen nach Kategorie</summary>
              <div className="mt-3 grid gap-5 sm:grid-cols-2">
                {p.categories.map((c) => (
                  <div key={c.id}><div className="mb-1 font-medium">{c.name}</div>
                    <ul className="space-y-0.5">{p.trades.filter((t) => t.categoryId === c.id && !t.parentId).flatMap((pt) => [pt, ...p.trades.filter((t) => t.parentId === pt.id)]).map((t) => <li key={t.id}><button type="button" onClick={() => onPicked([t.id], false)} className={cn("text-left hover:text-brand", t.parentId ? "pl-3 text-ink-2" : "")}>{t.name}</button></li>)}</ul>
                  </div>
                ))}
              </div>
            </details>
          )}
          {!p.direct && <p className="mt-6 text-xs text-ink-3">Sie haben bereits ein Leistungsverzeichnis? <Link href="/auftrag-erstellen?modus=professional" className="text-brand hover:underline">LV importieren (mit Zugang)</Link></p>}
        </div>
      )}

      {tab === "beschreiben" && (
        <div className="mt-5">
          <Textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder="z. B. Wir möchten im Altbau zwei Zimmer neu streichen, die alte Tapete muss runter, und im Flur sollen drei neue Steckdosen gesetzt werden." />
          <div className="mt-3 flex flex-wrap items-center gap-3"><Button onClick={describe} disabled={busy || text.trim().length < 5}>{busy ? "Wird ausgewertet …" : "Passende Leistungen finden"}</Button><Badge tone="info">{p.aiEnabled ? "KI-Assistent – Ergebnis ist ein Vorschlag" : "Testmodus: regelbasierte Erkennung (kein KI-Schlüssel hinterlegt)"}</Badge></div>
          {err && <p className="mt-2 text-sm text-bad">{err}</p>}
          {sugg && (
            <div className="mt-5 rounded-lg border border-border bg-surface p-4">
              <div className="font-medium">Vorschlag – bitte prüfen</div>
              {!sugg.trades.length && <p className="mt-2 text-sm text-ink-2">Wir konnten keine Leistung sicher zuordnen. Bitte über „Leistung suchen“ wählen.</p>}
              <ul className="mt-3 space-y-2">{sugg.trades.map((t) => (
                <li key={t.id}><label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={multiSel.includes(t.id)} onChange={() => setMultiSel((m) => m.includes(t.id) ? m.filter((x) => x !== t.id) : [...m, t.id])} />
                  <span><b>{t.name}</b><span className="block text-xs text-ink-3">{t.reason}</span></span></label></li>
              ))}</ul>
              {sugg.hints.map((h, i) => <p key={i} className="mt-2 text-xs text-ink-2">{h}</p>)}
              {sugg.trades.length > 0 && <Button className="mt-4" disabled={!multiSel.length || busy} onClick={() => void prefillAndGo(text, multiSel, sugg.projectKind)}>{busy ? "Angaben werden übernommen …" : <>Weiter mit {multiSel.length} Leistung{multiSel.length === 1 ? "" : "en"} <ChevronRight className="h-4 w-4" /></>}</Button>}
            </div>
          )}
        </div>
      )}

      {tab === "beschreiben" && <OwnAiBox p={p} onImport={(ids, desc, extra, kind) => void prefillAndGo(desc, ids, kind, extra)} busy={busy} />}

      {tab === "mehrere" && (
        <div className="mt-5">
          <p className="text-sm text-ink-2">Für Sanierungen und Bauprojekte: Wählen Sie alle Gewerke. Je Gewerk entsteht eine eigene Ausschreibung mit Leistungsverzeichnis, alles in einem Projekt.</p>
          <div className="mt-4 space-y-5">
            {p.categories.map((c) => {
              const ts = pool.filter((t) => t.categoryId === c.id && !t.parentId);
              if (!ts.length) return null;
              return (
                <div key={c.id}><div className="mb-2 text-sm font-medium">{c.name}</div>
                  <Tiles multi cols="grid-cols-2 sm:grid-cols-3" options={ts.map((t) => [t.id, t.name, ""])} value={multiSel} onPick={(id) => setMultiSel((m) => m.includes(id) ? m.filter((x) => x !== id) : [...m, id])} />
                </div>
              );
            })}
          </div>
          <div className="sticky bottom-0 mt-5 flex items-center justify-between gap-3 border-t border-border bg-bg py-3">
            <span className="text-sm text-ink-2">{multiSel.length} Gewerk{multiSel.length === 1 ? "" : "e"} gewählt</span>
            <Button disabled={!multiSel.length} onClick={() => onPicked(multiSel, true)}>Weiter <ChevronRight className="h-4 w-4" /></Button>
          </div>
        </div>
      )}
    </div>
  );
}

function PlzScreen({ s, set, onNext }: { s: State; set: (x: Partial<State>) => void; onNext: () => void }) {
  const bad = s.postalCode.length > 0 && !/^\d{5}$/.test(s.postalCode);
  return (
    <Screen title="Wo sollen die Arbeiten ausgeführt werden?" sub="Die genaue Adresse ist optional und wird Anbietern erst nach Ihrer Freigabe angezeigt.">
      <form onSubmit={(e) => { e.preventDefault(); if (/^\d{5}$/.test(s.postalCode) && s.city.trim().length >= 2) onNext(); }} className="grid max-w-lg gap-4 sm:grid-cols-[140px_1fr]">
        <Field label="PLZ" required error={bad ? "Fünf Ziffern" : null}><Input autoFocus inputMode="numeric" maxLength={5} value={s.postalCode} onChange={(e) => set({ postalCode: e.target.value.replace(/\D/g, "") })} /></Field>
        <Field label="Ort" required><Input value={s.city} onChange={(e) => set({ city: e.target.value })} /></Field>
        <Field label="Straße und Hausnummer" hint="optional" className="sm:col-span-2"><Input value={s.street} onChange={(e) => set({ street: e.target.value })} autoComplete="street-address" /></Field>
        <button type="submit" className="hidden" />
      </form>
    </Screen>
  );
}

function QuestionScreen({ q, tradeName, generic, value, estimated, onChange, onEstimated, onNext, aiSuggested }: {
  aiSuggested?: boolean; q: Question; tradeName?: string; generic: boolean; value: unknown; estimated: boolean;
  onChange: (v: unknown) => void; onEstimated: (on: boolean) => void; onNext: () => void;
}) {
  const unknown = value === UNKNOWN;
  const [local, setLocal] = useState(typeof value === "string" && !unknown ? value : "");
  const numErr = q.type === "number" && local !== "" && !/^\d+([.,]\d+)?$/.test(local.trim()) ? "Bitte eine Zahl eingeben." : null;
  const n = Number(local.replace(",", "."));
  const rangeErr = !numErr && q.type === "number" && local !== "" && ((q.minValue != null && n < Number(q.minValue)) || (q.maxValue != null && n > Number(q.maxValue))) ? `Bitte einen Wert zwischen ${q.minValue ?? "0"} und ${q.maxValue ?? "∞"} angeben.` : null;
  const commitText = (v: string) => { setLocal(v); onChange(v.trim() === "" ? undefined : q.type === "number" ? v.trim().replace(",", ".") : v); };
  return (
    <Screen title={q.label} sub={<>{tradeName && <span className="mr-2 font-medium text-ink">{tradeName}</span>}{q.required ? "" : <span className="text-ink-3">optional</span>}{q.technicalSensitive && <Badge tone="info" className="ml-2">technisch relevant</Badge>}</>}>
      {q.help && <p className="-mt-3 mb-4 text-sm text-ink-2">{q.help}</p>}
      {aiSuggested && <p className="-mt-1 mb-4 flex items-center gap-2 rounded-md bg-brand-soft px-3 py-2 text-sm text-brand"><Sparkles className="h-4 w-4 shrink-0" />Aus Ihrer Beschreibung übernommen. Bitte prüfen und mit „Weiter“ bestätigen.</p>}
      {generic && q.key === "scope_text" && <p className="-mt-2 mb-4 text-xs text-ink-3">Für diese Leistung gibt es noch keinen ausführlichen Fragenkatalog. Ihre Beschreibung wird als Pauschalposition übernommen.</p>}
      <div className={cn(unknown && "pointer-events-none opacity-40")}>
        {q.type === "single_choice" && <Tiles options={q.options.map((o) => [o.value, o.label, o.help ?? ""])} value={typeof value === "string" ? value : ""} onPick={(v) => { onChange(v === value ? undefined : v); if (v !== value) setTimeout(onNext, 150); }} />}
        {q.type === "boolean" && <Tiles options={[["yes", "Ja", ""], ["no", "Nein", ""]]} value={typeof value === "string" ? value : ""} onPick={(v) => { onChange(v); setTimeout(onNext, 150); }} />}
        {q.type === "multi_choice" && <><p className="mb-2 text-xs text-ink-3">Mehrfachauswahl möglich</p><Tiles multi options={q.options.map((o) => [o.value, o.label, o.help ?? ""])} value={Array.isArray(value) ? (value as string[]) : []} onPick={(v) => { const arr = Array.isArray(value) ? (value as string[]) : []; onChange(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]); }} /></>}
        {q.type === "number" && (
          <form onSubmit={(e) => { e.preventDefault(); if (!numErr && !rangeErr) onNext(); }}>
            <div className="flex items-center gap-2"><Input autoFocus inputMode="decimal" value={local} onChange={(e) => commitText(e.target.value.replace(/[^\d.,]/g, ""))} className="w-40 text-base" aria-label={q.label} />{q.unit && <span className="text-sm text-ink-2">{q.unit}</span>}</div>
            {(numErr || rangeErr) && <p className="mt-1 text-xs text-bad">{numErr ?? rangeErr}</p>}
            {isAnswered(value) && !unknown && <label className="mt-3 flex w-fit items-center gap-2 text-sm text-ink-2"><input type="checkbox" checked={estimated} onChange={(e) => onEstimated(e.target.checked)} /> Wert ist geschätzt</label>}
          </form>
        )}
        {(q.type === "text" || q.type === "date") && <Input autoFocus type={q.type === "date" ? "date" : "text"} value={local} onChange={(e) => commitText(e.target.value)} className="max-w-md" aria-label={q.label} />}
        {q.type === "textarea" && <Textarea autoFocus rows={5} value={local} onChange={(e) => commitText(e.target.value)} aria-label={q.label} />}
      </div>
      {q.allowUnknown && (
        <label className="mt-5 flex w-fit cursor-pointer items-center gap-2 text-sm text-ink-2">
          <input type="checkbox" checked={unknown} onChange={(e) => { if (e.target.checked) { setLocal(""); onChange(UNKNOWN); setTimeout(onNext, 150); } else onChange(undefined); }} /> Noch nicht bekannt
        </label>
      )}
    </Screen>
  );
}

function FilesScreen({ s, set, files, setFiles }: { s: State; set: (x: Partial<State>) => void; files: File[]; setFiles: (f: File[]) => void }) {
  const [err, setErr] = useState<string | null>(null);
  const add = (list: FileList | null) => {
    if (!list) return;
    const ok: File[] = [];
    for (const f of Array.from(list)) {
      if (f.size > 20 * 1024 * 1024) { setErr(`${f.name} ist größer als 20 MB.`); continue; }
      if (!/\.(jpe?g|png|webp|heic|pdf|dwg|dxf)$/i.test(f.name)) { setErr(`${f.name}: erlaubt sind Fotos (JPG, PNG, WEBP, HEIC), PDF, DWG und DXF.`); continue; }
      ok.push(f);
    }
    setFiles([...files, ...ok].slice(0, 10));
  };
  return (
    <Screen title="Haben Sie Fotos oder Pläne?" sub="Optional, aber empfohlen: Mit Fotos oder Grundrissen können Betriebe genauer kalkulieren.">
      <Tiles options={[["yes", "Ja, jetzt hinzufügen", ""], ["no", "Nein, vielleicht später", "Sie können Unterlagen auch nach dem Absenden ergänzen."]]} value={s.wantsFiles} onPick={(v) => set({ wantsFiles: v as State["wantsFiles"] })} />
      {s.wantsFiles === "yes" && (
        <div className="mt-5">
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed border-border-strong bg-surface px-4 py-8 text-center text-sm text-ink-2 hover:border-brand">
            <Upload className="h-6 w-6 text-brand" /><span><b className="text-ink">Dateien auswählen</b> oder Fotos aufnehmen</span><span className="text-xs">bis zu 10 Dateien, je max. 20 MB</span>
            <input type="file" multiple accept="image/*,.pdf,.dwg,.dxf" className="sr-only" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
          </label>
          {err && <p className="mt-2 text-xs text-bad">{err}</p>}
          {files.length > 0 && (
            <ul className="mt-3 divide-y divide-border rounded-lg border border-border bg-surface text-sm">
              {files.map((f, i) => <li key={i} className="flex items-center justify-between gap-2 px-3 py-2"><span className="flex min-w-0 items-center gap-2"><FileText className="h-4 w-4 shrink-0 text-ink-3" /><span className="truncate">{f.name}</span><span className="shrink-0 text-xs text-ink-3">{(f.size / 1024 / 1024).toFixed(1)} MB</span></span>
                <button type="button" aria-label={`${f.name} entfernen`} onClick={() => setFiles(files.filter((_, j) => j !== i))} className="text-ink-3 hover:text-bad"><Trash2 className="h-4 w-4" /></button></li>)}
            </ul>
          )}
          <p className="mt-2 text-xs text-ink-3">Dateien werden erst beim Absenden hochgeladen. Wenn Sie die Seite neu laden, müssen Sie sie erneut auswählen.</p>
        </div>
      )}
    </Screen>
  );
}

function NextButton({ s, cur, qns, onNext }: { s: State; cur: string; qns: Record<string, QN>; onNext: () => void }) {
  let ok = true, skip = false;
  if (cur === "plz") ok = /^\d{5}$/.test(s.postalCode) && s.city.trim().length >= 2;
  if (cur === "objekt") ok = !!s.propertyType;
  if (cur === "vorhaben") ok = !!s.projectKind;
  if (cur === "zeit") ok = !!s.timing && (s.timing !== "datum" || !!s.startDate);
  if (cur === "beschreibung") ok = s.title.trim().length >= 5;
  if (cur === "kunde") ok = s.customerType === "privat" || (s.customerType === "gewerblich" && !!s.clientType);
  if (cur === "dateien") ok = !!s.wantsFiles;
  if (cur === "budget") skip = !s.budget;
  if (cur === "pruefen") ok = !!s.directOrgSlug || s.publication === "public" || s.inviteOrgIds.length > 0;
  if (cur === "weitere") skip = s.tradeIds.length <= 1;
  if (cur.startsWith("wait:")) ok = false;
  if (cur.startsWith("q:")) {
    const [, tid, key] = cur.split(":");
    const q = qns[tid]?.questions.find((x) => x.key === key);
    const v = s.answers[tid]?.[key];
    if (q?.required) ok = isAnswered(v);
    else skip = !isAnswered(v);
    if (q?.type === "number" && isAnswered(v) && v !== UNKNOWN && !/^\d+(\.\d+)?$/.test(String(v))) ok = false;
  }
  return <Button onClick={onNext} disabled={!ok} variant={skip ? "secondary" : "primary"}>{cur === "pruefen" ? "Weiter zum Absenden" : skip ? "Überspringen" : "Weiter"} <ChevronRight className="h-4 w-4" /></Button>;
}

// ------------------------------------------------------------------ Prüfen
function ReviewScreen({ p, s, set, qns, tradeById, files, screens, go, matches }: {
  p: Props; s: State; set: (x: Partial<State>) => void; qns: Record<string, QN>; tradeById: Map<string, Trade>; files: File[]; screens: { id: string }[]; go: (id: string) => void;
  matches: { total: number; list: Match[] } | null;
}) {
  const [boq, setBoq] = useState<{ trade: string; items: { shortText: string; quantity: string | null; unit: string; optional: boolean }[] }[] | null>(null);
  useEffect(() => { void publicBoqPreviewAction({ tradeIds: s.tradeIds, answers: s.answers }).then((r) => { if (r.ok) setBoq(r.data); }); }, [s.tradeIds, s.answers]);
  // Vorauswahl: die drei besten Treffer (wie bei Portalen mit „max. 3 Angeboten“), einmalig
  useEffect(() => {
    if (!matches || s.picksInit || p.direct) return;
    if (!matches.total) set({ publication: "public", inviteOrgIds: [], picksInit: true });
    else set({ inviteOrgIds: matches.list.slice(0, 3).map((m) => m.id), picksInit: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matches, s.picksInit]);
  const togglePick = (id: string) => set({ inviteOrgIds: s.inviteOrgIds.includes(id) ? s.inviteOrgIds.filter((x) => x !== id) : s.inviteOrgIds.length >= 5 ? s.inviteOrgIds : [...s.inviteOrgIds, id] });
  const label = (list: [string, string, ...string[]][], k: string) => list.find((x) => x[0] === k)?.[1] ?? "–";
  const fmt = (q: Question, v: unknown) => {
    if (v === UNKNOWN) return <span className="text-warn">noch nicht bekannt</span>;
    if (Array.isArray(v)) return v.map((x) => q.options.find((o) => o.value === x)?.label ?? x).join(", ");
    if (q.type === "number") return `${String(v).replace(".", ",")}${q.unit ? ` ${q.unit}` : ""}`;
    if (q.type === "boolean") return v === "yes" ? "Ja" : "Nein";
    return q.options.find((o) => o.value === v)?.label ?? String(v);
  };
  const Row = ({ k, v, to }: { k: string; v: React.ReactNode; to: string }) => (
    <div className="flex items-start justify-between gap-3 py-2 text-sm"><span className="w-44 shrink-0 text-ink-2">{k}</span><span className="flex-1">{v}</span>{screens.some((x) => x.id === to) && <button type="button" onClick={() => go(to)} className="text-xs text-brand hover:underline">Ändern</button>}</div>
  );
  const missingQty = s.tradeIds.flatMap((tid) => (qns[tid]?.questions ?? []).filter((q) => q.type === "number" && q.required && visibleQuestions(qns[tid].questions, s.answers[tid] ?? {}).some((x) => x.key === q.key) && s.answers[tid]?.[q.key] === UNKNOWN));
  return (
    <Screen title="Bitte prüfen Sie Ihre Angaben" sub="Im nächsten Schritt legen Sie Ihren kostenlosen Zugang an oder melden sich an.">
      <div className="divide-y divide-border rounded-lg border border-border bg-surface px-4">
        <Row k="Leistung" v={s.tradeIds.map((t) => tradeById.get(t)?.name).join(", ")} to="start" />
        <Row k="Ort" v={`${s.street ? `${s.street}, ` : ""}${s.postalCode} ${s.city}`} to="plz" />
        <Row k="Immobilie / Vorhaben" v={`${label(p.propertyTypes, s.propertyType)} · ${label(p.projectKinds, s.projectKind)}`} to="objekt" />
        {s.tradeIds.map((tid) => {
          const qn = qns[tid]; if (!qn) return null;
          const vis = visibleQuestions(qn.questions, s.answers[tid] ?? {}).filter((q) => isAnswered(s.answers[tid]?.[q.key]));
          return vis.map((q) => <Row key={`${tid}-${q.key}`} k={q.label} v={<>{fmt(q, s.answers[tid][q.key])}{s.sources[tid]?.[q.key] === "estimated" && <span className="ml-1 text-xs text-ink-3">(geschätzt)</span>}{s.sources[tid]?.[q.key] === "ai_suggested" && <span className="ml-1 text-xs text-brand">(Vorschlag aus Beschreibung, ungeprüft)</span>}</>} to={`q:${tid}:${q.key}`} />);
        })}
        <Row k="Beginn" v={TIMING.find((t) => t[0] === s.timing)?.[1] + (s.timing === "datum" && s.startDate ? ` (${s.startDate.split("-").reverse().join(".")})` : "")} to="zeit" />
        {s.budget && <Row k="Budget" v={`${s.budget} € netto (nicht öffentlich)`} to="budget" />}
        <Row k="Fotos / Pläne" v={files.length ? `${files.length} Datei(en)` : "keine"} to="dateien" />
        <Row k="Titel" v={s.title} to="beschreibung" />
      </div>
      {missingQty.length > 0 && <div className="mt-4"><Alert tone="warn" title="Einige Mengen sind noch offen">Für „{missingQty.map((q) => q.label).join("“, „")}“ haben Sie „Noch nicht bekannt“ gewählt. Sie können Ihren Auftrag trotzdem anlegen; vor der Veröffentlichung ergänzen Sie die Mengen im Leistungsverzeichnis.</Alert></div>}

      {boq && boq.some((b) => b.items.length) && (
        <div className="mt-6">
          <h2 className="mb-1 text-sm font-semibold">Daraus entsteht Ihr Leistungsverzeichnis</h2>
          <p className="mb-2 text-xs text-ink-3">Alle Betriebe kalkulieren dieselben Positionen. So werden die Angebote vergleichbar. Sie können das LV nach dem Anlegen bearbeiten.</p>
          <div className="divide-y divide-border rounded-lg border border-border bg-surface text-sm">
            {boq.map((b) => b.items.map((i, k) => (
              <div key={`${b.trade}-${k}`} className="flex items-baseline justify-between gap-3 px-4 py-2">
                <span>{boq.length > 1 && k === 0 && <span className="mr-2 text-xs font-medium text-ink-3">{b.trade}</span>}{i.shortText}{i.optional && <span className="ml-1 text-xs text-ink-3">(Eventualposition)</span>}</span>
                <span className={cn("shrink-0 tabular-nums", i.quantity == null || Number(i.quantity) <= 0 ? "text-warn" : "text-ink-2")}>{i.quantity == null || Number(i.quantity) <= 0 ? "Menge offen" : `${Number(i.quantity).toLocaleString("de-DE", { maximumFractionDigits: 2 })} ${i.unit}`}</span>
              </div>
            )))}
          </div>
        </div>
      )}

      <h2 className="mb-2 mt-6 text-sm font-semibold">Ausschreibung</h2>
      <div className="space-y-4 rounded-lg border border-border bg-surface p-4 text-sm">
        <Field label="Angebote bis" hint="Mindestens 3 Tage, üblich sind 10 bis 14 Tage."><Input type="date" min={addDays(3)} value={s.bidDeadline} onChange={(e) => set({ bidDeadline: e.target.value })} className="max-w-xs" /></Field>
        {!p.direct ? (
          <div>
            <div className="mb-2 text-[13px] font-medium">Wer soll Ihre Anfrage erhalten?</div>
            <Tiles options={[["invited", "Nur ausgewählte Betriebe", "Höchstens 5, die Sie unten markieren. Niemand sonst sieht Ihre Anfrage."], ["public", "Alle passenden Betriebe", "Öffentlich auf dem Marktplatz; markierte Betriebe werden zusätzlich direkt eingeladen."]]}
              value={s.publication} onPick={(v) => set({ publication: v as State["publication"] })} />
            {matches && matches.total > 0 && (
              <div className="mt-4">
                <div className="mb-2 flex items-baseline justify-between"><span className="text-[13px] font-medium">Passende Betriebe ({matches.total})</span><span className="text-xs text-ink-3">{s.inviteOrgIds.length} von max. 5 gewählt</span></div>
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {matches.list.map((m) => {
                    const on = s.inviteOrgIds.includes(m.id);
                    return (
                      <li key={m.id}><label className={cn("flex cursor-pointer items-start gap-3 px-3 py-2.5", on && "bg-brand-soft")}>
                        <input type="checkbox" className="mt-1" checked={on} disabled={!on && s.inviteOrgIds.length >= 5} onChange={() => togglePick(m.id)} />
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-1.5 font-medium">{m.name}{m.verified && <BadgeCheck className="h-4 w-4 text-ok" aria-label="verifiziert" />}{m.isDemo && <Badge>Demo</Badge>}</span>
                          <span className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-ink-2">
                            {m.city && <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />{m.city}{m.distanceKm != null ? ` · ca. ${m.distanceKm} km` : ""}</span>}
                            <span className="inline-flex items-center gap-1"><Star className="h-3 w-3" />{m.rating != null ? `${String(m.rating).replace(".", ",")} (${m.reviewCount})` : "noch keine Bewertung"}</span>
                            <span>{m.trades.join(", ")}</span>
                          </span>
                        </span>
                        <Link href={`/unternehmen/${m.slug}`} target="_blank" className="shrink-0 text-xs text-brand hover:underline">Profil</Link>
                      </label></li>
                    );
                  })}
                </ul>
              </div>
            )}
            {matches && !matches.total && <p className="mt-3 text-ink-2">Für Ihre Region gibt es noch keinen passenden Betrieb im Netzwerk. Ihre Anfrage wird daher öffentlich ausgeschrieben.</p>}
          </div>
        ) : <p>Die Anfrage geht als Einladung nur an <b>{p.direct.name}</b>.</p>}
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-0.5" checked={s.standardTerms} onChange={(e) => set({ standardTerms: e.target.checked })} />
          <span>Standardbedingungen übernehmen: Einheitspreisvertrag, {s.customerType === "privat" ? "BGB-Werkvertrag, Zahlung nach Fertigstellung, Gewährleistung 5 Jahre" : "VOB/B, Abschlagszahlungen, 5 % Sicherheitseinbehalt, Gewährleistung 4 Jahre"}, Zahlungsziel 30 Tage.
            <span className="block text-xs text-ink-3">Ohne Haken legen Sie die Bedingungen nach dem Anlegen selbst fest; veröffentlicht wird dann erst danach.</span></span>
        </label>
      </div>
    </Screen>
  );
}

// ------------------------------------------------------------------ Konto (zuletzt)
function AccountScreen({ p, s, files, error, setError, onDone }: { p: Props; s: State; files: File[]; error: string | null; setError: (e: string | null) => void; onDone: () => void }) {
  const [mode, setMode] = useState<"register" | "login" | "session">(p.session ? "session" : "register");
  const [busy, setBusy] = useState(false);
  const [fe, setFe] = useState<Record<string, string>>({});
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true); setError(null); setFe({});
    const fd = new FormData(e.currentTarget);
    fd.set("accountMode", mode);
    const order = {
      tradeIds: s.tradeIds, answers: s.answers, sources: s.sources, projectKind: s.projectKind, propertyType: s.propertyType,
      postalCode: s.postalCode, city: s.city, street: s.street, timing: s.timing, startDate: s.startDate, budget: s.budget,
      title: s.title, description: s.description, bidDeadline: s.bidDeadline, standardTerms: s.standardTerms,
      publication: s.publication, inviteRecommended: s.inviteRecommended, directOrgSlug: s.directOrgSlug, inviteOrgIds: p.direct ? [] : s.inviteOrgIds,
      customerType: s.customerType || "privat", clientType: s.clientType,
    };
    fd.set("order", JSON.stringify(order));
    for (const f of files) fd.append("file", f);
    const r = await submitQuickOrderAction(fd);
    if (!r.ok) { setBusy(false); setError(r.error ?? null); setFe(r.fieldErrors ?? {}); return; }
    onDone();
    window.location.assign(r.redirectTo);
  };
  const gewerblich = s.customerType === "gewerblich";
  return (
    <Screen title="Fast geschafft: Wohin dürfen Betriebe ihre Angebote senden?" sub="Ihre Kontaktdaten sehen Betriebe erst, wenn Sie ein Angebot annehmen oder selbst Kontakt aufnehmen.">
      {p.session ? (
        <div className="rounded-lg border border-border bg-surface p-4 text-sm">Angemeldet als <b>{p.session.name}</b> ({p.session.org}).
          {!p.session.canOrder && <p className="mt-2 text-bad">Mit diesem Zugang können keine Aufträge erstellt werden (z. B. Handwerks- oder Bankzugang). Bitte melden Sie sich mit einem Auftraggeber-Zugang an.</p>}
        </div>
      ) : (
        <div className="flex gap-1 rounded-lg bg-subtle p-1 text-sm">
          {([["register", "Neu hier – Zugang anlegen"], ["login", "Ich habe schon einen Zugang"]] as const).map(([k, l]) => (
            <button key={k} type="button" onClick={() => { setMode(k); setFe({}); setError(null); }} className={cn("flex-1 rounded-md px-3 py-2", mode === k ? "bg-surface font-medium shadow-sm" : "text-ink-2")}>{l}</button>
          ))}
        </div>
      )}
      <form onSubmit={submit} className="mt-5 space-y-4">
        {mode === "register" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Ihr Name" required error={fe.name}><Input name="name" autoComplete="name" /></Field>
            {gewerblich && <Field label="Firma" required error={fe.company}><Input name="company" autoComplete="organization" /></Field>}
            <Field label="E-Mail" required error={fe.email} className={gewerblich ? "" : "sm:col-span-1"}><Input name="email" type="email" autoComplete="email" /></Field>
            <Field label="Passwort" required hint="Mindestens 10 Zeichen" error={fe.password}><Input name="password" type="password" autoComplete="new-password" /></Field>
            <label className="flex items-start gap-2 text-sm sm:col-span-2"><input type="checkbox" name="privacy" className="mt-1" /><span>Ich habe die Datenschutzhinweise gelesen und stimme der Verarbeitung meiner Daten zur Nutzung der Plattform zu.</span></label>
            {fe.privacy && <p className="text-xs text-bad sm:col-span-2">{fe.privacy}</p>}
          </div>
        )}
        {mode === "login" && (
          <div className="grid max-w-md gap-4">
            <Field label="E-Mail" required error={fe.email}><Input name="email" type="email" autoComplete="email" /></Field>
            <Field label="Passwort" required error={fe.password}><Input name="password" type="password" autoComplete="current-password" /></Field>
          </div>
        )}
        {error && <p role="alert" className="rounded-md bg-bad-soft px-3 py-2 text-sm text-bad">{error}</p>}
        <Button type="submit" size="lg" disabled={busy || (mode === "session" && !p.session?.canOrder)} className="w-full sm:w-auto">
          {busy ? "Auftrag wird angelegt …" : mode === "register" ? "Zugang anlegen und Auftrag absenden" : mode === "login" ? "Anmelden und Auftrag absenden" : "Auftrag absenden"}
        </Button>
        <p className="text-xs text-ink-3">Mit dem Absenden wird Ihr Auftrag als Ausschreibung angelegt{s.standardTerms ? " und – wenn alle Pflichtangaben vorliegen – sofort veröffentlicht" : ""}. Andernfalls landen Sie direkt bei den noch offenen Punkten. In dieser Umgebung werden keine E-Mails versendet.</p>
      </form>
    </Screen>
  );
}

// ------------------------------------------------------------------ Eigenes ChatGPT / Claude verwenden
function buildPrompt(p: Props) {
  const services = p.trades.map((t) => `${t.key} = ${t.name}`).join("\n");
  return `Du hilfst mir, einen Handwerker- bzw. Bauauftrag für die Bauplattform vorzubereiten.
Stelle mir nacheinander kurze Fragen (immer nur eine Frage pro Nachricht), bis du Folgendes weißt:
- welche Leistung(en) ich brauche (nur Schlüssel aus der Liste unten)
- Postleitzahl und Ort
- Art der Immobilie und des Vorhabens
- was genau gemacht werden soll, mit Maßen und Mengen (Flächen in m², Längen in m, Raumhöhe, Anzahl), Zustand, Material, Besonderheiten wie Etage oder Zugang
- wann begonnen werden soll und optional mein Budget
Erfinde nichts. Wenn ich etwas nicht weiß, schreibe das so in die Beschreibung.

Wenn du alles hast, antworte NUR mit einem Codeblock in genau diesem Format:
BAUPLATTFORM-AUFTRAG
{"leistungen":["<schlüssel>"],"plz":"12345","ort":"...","strasse":"","objekt":"<${p.propertyTypes.map((x) => x[0]).join("|")}>","vorhaben":"<${KIND_SUBSET.join("|")}>","beginn":"<${TIMING.map((x) => x[0]).join("|")}>","wunschtermin":"JJJJ-MM-TT oder leer","budget":"Zahl in Euro oder leer","titel":"kurzer Titel ohne Gewerk","beschreibung":"ausführliche Beschreibung mit allen Maßen und Details"}

Leistungen (Schlüssel = Name):
${services}`;
}

const ImportSchema = (p: Props) => (raw: unknown) => {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const str = (k: string) => (typeof r[k] === "string" ? (r[k] as string).trim() : "");
  const keys = Array.isArray(r.leistungen) ? (r.leistungen as unknown[]).filter((x): x is string => typeof x === "string") : [];
  const ids = keys.map((k) => p.trades.find((t) => t.key === k)?.id).filter((x): x is string => !!x).slice(0, 6);
  if (!ids.length) return null;
  const extra: Partial<State> = {};
  if (/^\d{5}$/.test(str("plz"))) extra.postalCode = str("plz");
  if (str("ort")) extra.city = str("ort").slice(0, 80);
  if (str("strasse")) extra.street = str("strasse").slice(0, 120);
  if (p.propertyTypes.some((x) => x[0] === str("objekt"))) extra.propertyType = str("objekt");
  if (TIMING.some((x) => x[0] === str("beginn"))) extra.timing = str("beginn");
  if (/^\d{4}-\d{2}-\d{2}$/.test(str("wunschtermin"))) { extra.startDate = str("wunschtermin"); extra.timing = "datum"; }
  if (/^\d[\d.,]*$/.test(str("budget"))) extra.budget = str("budget");
  if (str("titel").length >= 5) extra.title = str("titel").slice(0, 140);
  const kind = KIND_SUBSET.includes(str("vorhaben")) ? str("vorhaben") : null;
  return { ids, desc: str("beschreibung").slice(0, 5000), extra, kind };
};

function OwnAiBox({ p, onImport, busy }: { p: Props; onImport: (ids: string[], desc: string, extra: Partial<State>, kind: string | null) => void; busy: boolean }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pasted, setPasted] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const prompt = useMemo(() => buildPrompt(p), [p]);
  const copy = async () => { try { await navigator.clipboard.writeText(prompt); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { setErr("Kopieren nicht möglich. Bitte den Text unten markieren und kopieren."); } };
  const doImport = () => {
    setErr(null);
    const m = pasted.match(/\{[\s\S]*\}/);
    let parsed: ReturnType<ReturnType<typeof ImportSchema>> = null;
    try { parsed = m ? ImportSchema(p)(JSON.parse(m[0])) : null; } catch { parsed = null; }
    if (!parsed) return setErr("Das Ergebnis konnte nicht gelesen werden. Bitte den kompletten Block ab „BAUPLATTFORM-AUFTRAG“ einfügen.");
    onImport(parsed.ids, parsed.desc, parsed.extra, parsed.kind);
  };
  return (
    <div className="mt-8 rounded-lg border border-border bg-surface p-4">
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center justify-between text-left">
        <span><span className="block text-sm font-medium">Lieber mit Ihrem eigenen ChatGPT oder Claude?</span><span className="block text-xs text-ink-2">Ihr KI-Assistent stellt Ihnen die Fragen, Sie fügen das Ergebnis hier ein.</span></span>
        <ChevronRight className={cn("h-4 w-4 text-ink-3 transition", open && "rotate-90")} />
      </button>
      {open && (
        <ol className="mt-4 space-y-4 text-sm">
          <li><div className="font-medium">1. Anleitung kopieren</div>
            <p className="mt-1 text-ink-2">Fügen Sie sie in einen neuen Chat in ChatGPT, Claude oder einem anderen KI-Assistenten ein und beantworten Sie dessen Fragen.</p>
            <div className="mt-2 flex flex-wrap gap-2"><Button variant="secondary" size="sm" onClick={copy}>{copied ? "Kopiert ✓" : "Anleitung kopieren"}</Button>
              <a href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center rounded-md px-2 text-brand hover:underline">ChatGPT öffnen ↗</a>
              <a href="https://claude.ai/new" target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center rounded-md px-2 text-brand hover:underline">Claude öffnen ↗</a></div>
            <details className="mt-2"><summary className="cursor-pointer text-xs text-ink-3">Anleitung ansehen</summary><pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-md bg-subtle p-2 text-xs">{prompt}</pre></details>
          </li>
          <li><div className="font-medium">2. Ergebnis hier einfügen</div>
            <Textarea rows={4} className="mt-2 font-mono text-xs" value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder={"BAUPLATTFORM-AUFTRAG\n{\"leistungen\":[...], ...}"} />
            {err && <p className="mt-1 text-xs text-bad">{err}</p>}
            <Button className="mt-2" size="sm" disabled={busy || pasted.trim().length < 10} onClick={doImport}>{busy ? "Wird übernommen …" : "Übernehmen und prüfen"}</Button>
            <p className="mt-2 text-xs text-ink-3">Alle übernommenen Angaben sind Vorschläge. Sie prüfen jede Frage anschließend selbst.</p>
          </li>
        </ol>
      )}
    </div>
  );
}
