"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronLeft, ChevronRight, CircleAlert, FileText, Trash2, Upload } from "lucide-react";
import { saveDraftAction, generateBoqAction, publishDraftAction, uploadDraftDocumentAction, deleteDocumentAction, suggestTradesAction } from "@/app/actions/wizard";
import type { DraftData, CompletenessCheck } from "@/modules/tenders/service";
import { visibleQuestions, questionnaireCompleteness, UNKNOWN, type Question } from "@/modules/questionnaire/engine";
import { Alert, Badge, Button, Field, Input, Select, Textarea, Progress, LinkButton } from "@/components/ui";
import { SourceBadge } from "@/components/status";
import { PROJECT_KINDS, PROPERTY_TYPES, VISIBILITY, CONTRACT_TYPES } from "@/lib/labels";
import { formatEUR, formatQty } from "@/lib/money";
import { cn } from "@/lib/utils";

type Trade = { id: string; key: string; name: string; parentId: string | null; categoryId: string; keywords: string[]; hasQuestionnaire: boolean };
type QN = { tradeId: string; tradeName: string; generic: boolean; questions: Question[]; ruleCount: number };
type Props = {
  draft: { id: string; mode: "guided" | "professional" | "ai"; status: string; step: string; data: DraftData };
  categories: { id: string; name: string }[]; trades: Trade[]; questionnaires: QN[];
  projects: { id: string; name: string; city: string; postalCode: string }[];
  docs: { id: string; name: string; category: string; sharedWithBidders: boolean }[]; docCategories: [string, string][]; acceptedExt: string[];
  boq: { id: string; itemCount: number; sectionCount: number; estimateCents: number | null; preview: { ordinal: string; shortText: string; quantity: string; unit: string; quantitySource: string }[]; stale: boolean } | null;
  completeness: { score: number; checks: CompletenessCheck[]; blocking: CompletenessCheck[]; openQuestions: number; unknown: number };
  linkedProjectName: string | null; aiLabel: string; matchingContractors: number;
};

const STEPS = [
  { key: "ki", label: "Beschreibung" }, { key: "kind", label: "Vorhaben" }, { key: "project", label: "Projekt" }, { key: "trades", label: "Gewerke" },
  { key: "questions", label: "Fragen" }, { key: "details", label: "Projektdaten" }, { key: "documents", label: "Unterlagen" }, { key: "boq", label: "Leistungsverzeichnis" },
  { key: "terms", label: "Bedingungen" }, { key: "publication", label: "Veröffentlichung" }, { key: "review", label: "Prüfen & veröffentlichen" },
] as const;
type StepKey = (typeof STEPS)[number]["key"];

export function Wizard(p: Props) {
  const router = useRouter();
  const steps = STEPS.filter((s) => s.key !== "ki" || p.draft.mode === "ai" || p.draft.data.aiPrompt);
  const initial = (steps.find((s) => s.key === p.draft.step)?.key ?? steps[0].key) as StepKey;
  const [step, setStep] = useState<StepKey>(initial);
  const [data, setData] = useState<DraftData>(p.draft.data);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "dirty" | "error">("saved");
  const [saveError, setSaveError] = useState<string | null>(null);
  const pending = useRef<Partial<DraftData>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [navPending, startNav] = useTransition();
  const readOnly = p.draft.status !== "in_progress";

  const flush = useCallback(async (nextStep?: string) => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const patch = pending.current;
    pending.current = {};
    if (!Object.keys(patch).length && !nextStep) return true;
    setSaveState("saving");
    const r = await saveDraftAction(p.draft.id, patch, nextStep);
    if (!r.ok) { setSaveState("error"); setSaveError(r.error); return false; }
    setSaveState("saved"); setSaveError(null);
    return true;
  }, [p.draft.id]);

  const update = useCallback(<K extends keyof DraftData>(key: K, value: DraftData[K], immediate = false) => {
    if (readOnly) return;
    setData((d) => ({ ...d, [key]: value }));
    pending.current = { ...pending.current, [key]: value };
    setSaveState("dirty");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), immediate ? 0 : 700);
  }, [flush, readOnly]);

  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (Object.keys(pending.current).length) { e.preventDefault(); } };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, []);

  const go = async (k: StepKey) => {
    await flush(k);
    setStep(k);
    startNav(() => { router.replace(`/app/neu/${p.draft.id}?schritt=${k}`, { scroll: false }); router.refresh(); });
    window.scrollTo({ top: 0 });
  };
  const idx = steps.findIndex((s) => s.key === step);
  const next = steps[idx + 1]?.key as StepKey | undefined;
  const prev = steps[idx - 1]?.key as StepKey | undefined;
  const okKeys = new Set(p.completeness.checks.filter((c) => c.ok).map((c) => c.key));
  const stepDone: Partial<Record<StepKey, boolean>> = {
    kind: okKeys.has("kind") && okKeys.has("property"), trades: okKeys.has("trades"), questions: okKeys.has("questions") && okKeys.has("trades"),
    project: data.projectMode === "existing" ? !!data.projectId : !!data.projectMode, details: okKeys.has("project") && okKeys.has("deadline"),
    documents: okKeys.has("documents"), boq: okKeys.has("boq") && okKeys.has("quantities"), terms: okKeys.has("terms"), publication: okKeys.has("publication"),
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
      <nav aria-label="Schritte" className="no-print">
        <div className="mb-3 flex items-center justify-between lg:block">
          <Link href="/app/neu" className="text-sm text-ink-2 hover:text-ink">← Alle Entwürfe</Link>
          <SaveIndicator state={saveState} error={saveError} />
        </div>
        <ol className="flex gap-1 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible">
          {steps.map((s, i) => (
            <li key={s.key} className="shrink-0">
              <button type="button" onClick={() => go(s.key)} aria-current={s.key === step ? "step" : undefined}
                className={cn("flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm", s.key === step ? "bg-brand-soft font-medium text-brand" : "text-ink-2 hover:bg-subtle")}>
                <span className={cn("grid h-5 w-5 shrink-0 place-items-center rounded-full border text-[11px]", stepDone[s.key] ? "border-ok bg-ok text-white" : "border-border-strong")}>{stepDone[s.key] ? <Check className="h-3 w-3" /> : i + 1}</span>
                <span className="whitespace-nowrap">{s.label}</span>
              </button>
            </li>
          ))}
        </ol>
        <div className="mt-4 hidden rounded-md border border-border bg-surface p-3 lg:block">
          <div className="flex justify-between text-xs text-ink-2"><span>Vollständigkeit</span><b>{p.completeness.score} %</b></div>
          <div className="mt-2"><Progress value={p.completeness.score} tone={p.completeness.score >= 80 ? "ok" : p.completeness.score >= 50 ? "warn" : "bad"} /></div>
        </div>
      </nav>

      <div className={cn("min-w-0", navPending && "opacity-70")}>
        {readOnly && <div className="mb-4"><Alert tone="info" title="Bereits veröffentlicht">Dieser Entwurf wurde in eine Ausschreibung überführt und ist schreibgeschützt.</Alert></div>}
        {step === "ki" && <StepAi p={p} data={data} update={update} onDone={() => go("kind")} />}
        {step === "kind" && <StepKind data={data} update={update} />}
        {step === "project" && <StepProject p={p} data={data} update={update} />}
        {step === "trades" && <StepTrades p={p} data={data} update={update} />}
        {step === "questions" && <StepQuestions p={p} data={data} update={update} onTrades={() => go("trades")} />}
        {step === "details" && <StepDetails p={p} data={data} update={update} />}
        {step === "documents" && <StepDocuments p={p} />}
        {step === "boq" && <StepBoq p={p} flush={flush} />}
        {step === "terms" && <StepTerms data={data} update={update} />}
        {step === "publication" && <StepPublication p={p} data={data} update={update} />}
        {step === "review" && <StepReview p={p} data={data} flush={flush} go={go} />}

        <div className="no-print mt-8 flex items-center justify-between border-t border-border pt-4">
          {prev ? <Button variant="secondary" onClick={() => go(prev)}><ChevronLeft className="h-4 w-4" /> Zurück</Button> : <span />}
          {next && <Button onClick={() => go(next)}>Weiter <ChevronRight className="h-4 w-4" /></Button>}
        </div>
      </div>
    </div>
  );
}

function SaveIndicator({ state, error }: { state: string; error: string | null }) {
  const t = { saved: "Gespeichert", saving: "Speichert …", dirty: "Ungespeicherte Änderungen", error: "Speichern fehlgeschlagen" }[state];
  return <span role="status" title={error ?? undefined} className={cn("text-xs", state === "error" ? "text-bad" : "text-ink-3")}>{t}{error ? `: ${error}` : ""}</span>;
}

type U = <K extends keyof DraftData>(key: K, value: DraftData[K], immediate?: boolean) => void;
const H = ({ title, sub }: { title: string; sub?: string }) => <div className="mb-5"><h1 className="text-xl font-semibold">{title}</h1>{sub && <p className="mt-1 text-sm text-ink-2">{sub}</p>}</div>;

function Choice({ selected, onClick, title, sub }: { selected: boolean; onClick: () => void; title: string; sub?: string }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={selected}
      className={cn("rounded-lg border p-3 text-left transition", selected ? "border-brand bg-brand-soft ring-1 ring-brand" : "border-border bg-surface hover:border-border-strong")}>
      <div className="text-sm font-medium">{title}</div>{sub && <div className="mt-0.5 text-xs text-ink-2">{sub}</div>}
    </button>
  );
}

// ------------------------------------------------------------------ Schritt: KI-Beschreibung
function StepAi({ p, data, update, onDone }: { p: Props; data: DraftData; update: U; onDone: () => void }) {
  const [text, setText] = useState(data.aiPrompt ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<{ provider: string; trades: { id: string; key: string; name: string }[]; projectKind: string | null; reasons: Record<string, string>; hints: string[] } | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const run = async () => {
    setBusy(true); setErr(null);
    update("aiPrompt", text);
    const r = await suggestTradesAction(text);
    setBusy(false);
    if (!r.ok) return setErr(r.error);
    setRes(r.data!); setPicked(new Set(r.data!.trades.map((t) => t.id)));
  };
  const accept = () => {
    const ids = [...new Set([...(data.tradeIds ?? []), ...picked])];
    update("tradeIds", ids, true);
    update("scope", ids.length > 1 ? "multi" : "single", true);
    if (res?.projectKind && !data.projectKind) update("projectKind", res.projectKind, true);
    onDone();
  };
  return (
    <div>
      <H title="Vorhaben beschreiben" sub="Beschreiben Sie in eigenen Worten, was gemacht werden soll. Sie erhalten einen Vorschlag, den Sie vor der Übernahme prüfen." />
      <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} placeholder="z. B. Wir bauen eine Büroetage mit 400 m² um: neue Trennwände in Trockenbau, abgehängte Akustikdecken, neuer Teppichboden und Malerarbeiten." />
      <div className="mt-3 flex items-center gap-3"><Button onClick={run} disabled={busy}>{busy ? "Wird ausgewertet …" : "Vorschlag erzeugen"}</Button><Badge tone="info">{p.aiLabel}</Badge></div>
      {err && <p className="mt-2 text-sm text-bad">{err}</p>}
      {res && (
        <div className="mt-5 rounded-lg border border-border bg-surface p-4">
          <div className="flex items-center gap-2"><h2 className="font-semibold">Vorschlag</h2><SourceBadge source="ai_suggested" /></div>
          {res.trades.length === 0 && <p className="mt-2 text-sm text-ink-2">Keine Gewerke erkannt.</p>}
          <ul className="mt-3 space-y-2">
            {res.trades.map((t) => (
              <li key={t.id}><label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={picked.has(t.id)} onChange={(e) => { const s = new Set(picked); if (e.target.checked) s.add(t.id); else s.delete(t.id); setPicked(s); }} />
                <span><b>{t.name}</b><span className="block text-xs text-ink-3">{res.reasons[t.key]}</span></span></label></li>
            ))}
          </ul>
          {res.projectKind && <p className="mt-3 text-sm">Art des Vorhabens: <b>{PROJECT_KINDS.find((k) => k[0] === res.projectKind)?.[1] ?? res.projectKind}</b></p>}
          {res.hints.map((h, i) => <p key={i} className="mt-2 text-xs text-ink-2">{h}</p>)}
          <div className="mt-4 flex gap-2"><Button onClick={accept} disabled={!picked.size}>Auswahl übernehmen</Button><Button variant="ghost" onClick={onDone}>Ohne Übernahme weiter</Button></div>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Schritt: Vorhaben
function StepKind({ data, update }: { data: DraftData; update: U }) {
  return (
    <div>
      <H title="Was haben Sie vor?" sub="Diese Angaben helfen, passende Fragen zu stellen und die richtigen Betriebe zu finden." />
      <h2 className="mb-2 text-sm font-semibold">Art des Vorhabens</h2>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {PROJECT_KINDS.map(([k, l, s]) => <Choice key={k} selected={data.projectKind === k} onClick={() => update("projectKind", k)} title={l} sub={s} />)}
      </div>
      <h2 className="mb-2 mt-6 text-sm font-semibold">Immobilienart</h2>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {PROPERTY_TYPES.map(([k, l]) => <Choice key={k} selected={data.propertyType === k} onClick={() => update("propertyType", k)} title={l} />)}
      </div>
      <h2 className="mb-2 mt-6 text-sm font-semibold">Umfang</h2>
      <div className="grid gap-2 sm:grid-cols-3">
        <Choice selected={data.scope === "single"} onClick={() => update("scope", "single")} title="Einzelnes Gewerk" sub="z. B. nur Trockenbau" />
        <Choice selected={data.scope === "multi"} onClick={() => update("scope", "multi")} title="Mehrere Gewerke" sub="Je Gewerk eine eigene Ausschreibung" />
        <Choice selected={data.scope === "gc"} onClick={() => update("scope", "gc")} title="Generalunternehmer" sub="Gesamtleistung an einen Anbieter" />
      </div>
      {data.scope === "gc" && <p className="mt-2 text-xs text-ink-2">Hinweis: Für GU-Vergaben wählen Sie alle Gewerke aus. Die Ausschreibung wird je Gewerk erstellt; eine gebündelte GU-Paketvergabe ist <b>noch nicht verfügbar</b>.</p>}
    </div>
  );
}

// ------------------------------------------------------------------ Schritt: Projekt
function StepProject({ p, data, update }: { p: Props; data: DraftData; update: U }) {
  return (
    <div>
      <H title="Zu welchem Projekt gehört der Auftrag?" sub="Aufträge, Rechnungen und Baukosten werden dem Projekt zugeordnet." />
      <div className="grid gap-2 sm:grid-cols-2">
        <Choice selected={data.projectMode === "new"} onClick={() => update("projectMode", "new")} title="Neues Projekt anlegen" sub="Die Projektdaten erfassen Sie im Schritt „Projektdaten“." />
        <Choice selected={data.projectMode === "existing"} onClick={() => update("projectMode", "existing")} title="Bestehendes Projekt" sub={p.projects.length ? `${p.projects.length} Projekt(e) vorhanden` : "Noch keine Projekte vorhanden"} />
      </div>
      {data.projectMode === "existing" && (
        <div className="mt-4 max-w-lg">
          {p.projects.length ? (
            <Field label="Projekt" required>
              <Select value={data.projectId ?? ""} onChange={(e) => update("projectId", e.target.value, true)}>
                <option value="">Bitte wählen …</option>
                {p.projects.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.postalCode} {x.city})</option>)}
              </Select>
            </Field>
          ) : <p className="text-sm text-ink-2">Sie haben noch keine Projekte. Bitte „Neues Projekt anlegen“ wählen.</p>}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Schritt: Gewerke
function StepTrades({ p, data, update }: { p: Props; data: DraftData; update: U }) {
  const [q, setQ] = useState("");
  const sel = new Set(data.tradeIds ?? []);
  const toggle = (id: string) => {
    const s = new Set(sel);
    if (s.has(id)) s.delete(id); else { if (data.scope === "single") s.clear(); s.add(id); }
    update("tradeIds", [...s], true);
  };
  const s = q.trim().toLowerCase();
  const match = (t: Trade) => !s || t.name.toLowerCase().includes(s) || t.keywords.some((k) => k.toLowerCase().includes(s));
  return (
    <div>
      <H title="Welche Gewerke werden benötigt?" sub={data.scope === "single" ? "Wählen Sie ein Gewerk. Für mehrere Gewerke stellen Sie im Schritt „Vorhaben“ den Umfang um." : "Wählen Sie alle benötigten Gewerke. Je Gewerk entsteht eine eigene Ausschreibung."} />
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Gewerk oder Leistung suchen, z. B. Rigips, Estrich, Wallbox" className="max-w-md" aria-label="Gewerk suchen" />
      {sel.size > 0 && <div className="mt-3 flex flex-wrap gap-2">{[...sel].map((id) => { const t = p.trades.find((x) => x.id === id); return t && <button key={id} onClick={() => toggle(id)} className="rounded-full bg-brand px-3 py-1 text-xs text-white">{t.name} ×</button>; })}</div>}
      <div className="mt-5 space-y-5">
        {p.categories.map((c) => {
          const ts = p.trades.filter((t) => t.categoryId === c.id && !t.parentId && (match(t) || p.trades.some((ch) => ch.parentId === t.id && match(ch))));
          if (!ts.length) return null;
          return (
            <section key={c.id}>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-3">{c.name}</h2>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {ts.map((t) => {
                  const children = p.trades.filter((ch) => ch.parentId === t.id && (s ? match(ch) : true));
                  return (
                    <div key={t.id} className={cn("rounded-lg border p-3", sel.has(t.id) ? "border-brand bg-brand-soft" : "border-border bg-surface")}>
                      <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                        <input type="checkbox" checked={sel.has(t.id)} onChange={() => toggle(t.id)} /> {t.name}
                        {t.hasQuestionnaire && <Badge tone="ok" className="ml-auto">Fragenkatalog</Badge>}
                      </label>
                      {children.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {children.map((ch) => <button key={ch.id} type="button" onClick={() => toggle(ch.id)} className={cn("rounded border px-2 py-0.5 text-xs", sel.has(ch.id) ? "border-brand bg-brand text-white" : "border-border text-ink-2 hover:bg-subtle")}>{ch.name}</button>)}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Schritt: Fragenkatalog
function StepQuestions({ p, data, update, onTrades }: { p: Props; data: DraftData; update: U; onTrades: () => void }) {
  const [active, setActive] = useState(p.questionnaires[0]?.tradeId);
  if (!p.questionnaires.length) return <div><H title="Fragen zum Auftrag" /><Alert tone="warn">Bitte wählen Sie zuerst ein Gewerk. <button className="underline" onClick={onTrades}>Zu den Gewerken</button></Alert></div>;
  const qn = p.questionnaires.find((x) => x.tradeId === active) ?? p.questionnaires[0];
  const answers = data.answers?.[qn.tradeId] ?? {};
  const sources = data.sources?.[qn.tradeId] ?? {};
  const vis = visibleQuestions(qn.questions, answers);
  const comp = questionnaireCompleteness(qn.questions, answers);
  const setAnswer = (key: string, v: unknown, source?: string) => {
    const nextA = { ...answers };
    if (v === undefined || v === "") delete nextA[key]; else nextA[key] = v;
    update("answers", { ...(data.answers ?? {}), [qn.tradeId]: nextA });
    const src = source ?? (v === UNKNOWN ? "unknown" : sources[key] === "estimated" ? "estimated" : "confirmed");
    update("sources", { ...(data.sources ?? {}), [qn.tradeId]: { ...sources, [key]: src } });
  };
  return (
    <div>
      <H title="Fragen zum Auftrag" sub="Beantworten Sie, was Sie wissen. Unbekanntes können Sie als „Noch nicht bekannt“ markieren – die Anbieter werden darauf hingewiesen." />
      {p.questionnaires.length > 1 && (
        <div className="mb-4 flex flex-wrap gap-1">
          {p.questionnaires.map((x) => { const c = questionnaireCompleteness(x.questions, data.answers?.[x.tradeId] ?? {}); return (
            <button key={x.tradeId} onClick={() => setActive(x.tradeId)} className={cn("rounded-md border px-3 py-1.5 text-sm", x.tradeId === qn.tradeId ? "border-brand bg-brand-soft text-brand" : "border-border")}>{x.tradeName} <span className="text-xs text-ink-3">{c.pct} %</span></button>
          ); })}
        </div>
      )}
      <div className="mb-4 flex items-center gap-3 text-sm"><span className="text-ink-2">{qn.tradeName}: {comp.answered} von {comp.total} beantwortet{comp.unknown ? `, ${comp.unknown} noch nicht bekannt` : ""}</span>
        {qn.generic && <Badge tone="warn">Allgemeiner Fragenkatalog</Badge>}</div>
      {qn.generic && <p className="mb-4 text-xs text-ink-2">Für dieses Gewerk gibt es noch keinen spezifischen Fragenkatalog. Die allgemeinen Fragen erzeugen eine Pauschalposition; Details ergänzen Sie im LV.</p>}
      <div className="space-y-4">
        {vis.map((q) => <QuestionField key={q.id} q={q} value={answers[q.key]} source={sources[q.key]} onChange={(v, s) => setAnswer(q.key, v, s)} />)}
      </div>
    </div>
  );
}

function QuestionField({ q, value, source, onChange }: { q: Question; value: unknown; source?: string; onChange: (v: unknown, source?: string) => void }) {
  const unknown = value === UNKNOWN;
  const [local, setLocal] = useState<string>(typeof value === "string" && !unknown ? value : typeof value === "number" ? String(value) : "");
  useEffect(() => { if (unknown) setLocal(""); }, [unknown]);
  const numErr = q.type === "number" && local !== "" && !/^\d+([.,]\d+)?$/.test(local.trim()) ? "Bitte eine Zahl eingeben." : null;
  const rangeErr = !numErr && q.type === "number" && local !== "" && ((q.minValue && Number(local.replace(",", ".")) < Number(q.minValue)) || (q.maxValue && Number(local.replace(",", ".")) > Number(q.maxValue))) ? `Bitte einen Wert zwischen ${q.minValue ?? "0"} und ${q.maxValue ?? "∞"} angeben.` : null;
  return (
    <fieldset className={cn("rounded-lg border bg-surface p-4", unknown ? "border-warn/50" : "border-border")}>
      <legend className="sr-only">{q.label}</legend>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="text-sm font-medium">{q.label}{q.required && <span className="text-bad"> *</span>}{q.technicalSensitive && <Badge tone="info" className="ml-2">technisch relevant</Badge>}</div>
        {source && value !== undefined && <SourceBadge source={source} />}
      </div>
      {q.help && <p className="mt-1 text-xs text-ink-2">{q.help}</p>}
      <div className={cn("mt-3", unknown && "pointer-events-none opacity-40")}>
        {q.type === "single_choice" && (
          <div className="grid gap-2 sm:grid-cols-2">
            {q.options.map((o) => <Choice key={o.value} selected={value === o.value} onClick={() => onChange(value === o.value ? undefined : o.value)} title={o.label} sub={o.help ?? undefined} />)}
          </div>
        )}
        {q.type === "multi_choice" && (
          <div className="grid gap-2 sm:grid-cols-2">
            {q.options.map((o) => { const arr = Array.isArray(value) ? (value as string[]) : []; const on = arr.includes(o.value); return (
              <label key={o.value} className={cn("flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm", on ? "border-brand bg-brand-soft" : "border-border")}>
                <input type="checkbox" className="mt-0.5" checked={on} onChange={() => onChange(on ? arr.filter((x) => x !== o.value) : [...arr, o.value])} />
                <span>{o.label}{o.help && <span className="block text-xs text-ink-2">{o.help}</span>}</span>
              </label>
            ); })}
          </div>
        )}
        {q.type === "boolean" && (
          <div className="flex gap-2">
            {[["yes", "Ja"], ["no", "Nein"]].map(([v, l]) => <Choice key={v} selected={value === v} onClick={() => onChange(v)} title={l} />)}
          </div>
        )}
        {q.type === "number" && (
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <Input inputMode="decimal" value={local} onChange={(e) => setLocal(e.target.value)} onBlur={() => { if (!numErr) onChange(local.trim() === "" ? undefined : local.trim().replace(",", ".")); }} className="w-36" aria-label={q.label} />
              {q.unit && <span className="text-sm text-ink-2">{q.unit}</span>}
            </div>
            {value !== undefined && !unknown && (
              <label className="flex items-center gap-1.5 text-xs text-ink-2"><input type="checkbox" checked={source === "estimated"} onChange={(e) => onChange(value, e.target.checked ? "estimated" : "confirmed")} /> Wert ist geschätzt</label>
            )}
          </div>
        )}
        {(q.type === "text" || q.type === "date") && <Input type={q.type === "date" ? "date" : "text"} value={local} onChange={(e) => setLocal(e.target.value)} onBlur={() => onChange(local.trim() || undefined)} className="max-w-md" aria-label={q.label} />}
        {q.type === "textarea" && <Textarea value={local} onChange={(e) => setLocal(e.target.value)} onBlur={() => onChange(local.trim() || undefined)} aria-label={q.label} />}
        {(numErr || rangeErr) && <p className="mt-1 text-xs text-bad">{numErr ?? rangeErr}</p>}
      </div>
      {q.allowUnknown && (
        <label className="mt-3 flex w-fit items-center gap-2 text-xs text-ink-2"><input type="checkbox" checked={unknown} onChange={(e) => onChange(e.target.checked ? UNKNOWN : undefined)} /> Noch nicht bekannt</label>
      )}
    </fieldset>
  );
}

// ------------------------------------------------------------------ Schritt: Projektdaten
function StepDetails({ p, data, update }: { p: Props; data: DraftData; update: U }) {
  const pr = data.project ?? {};
  const set = (k: string, v: unknown) => update("project", { ...pr, [k]: v });
  const existing = data.projectMode === "existing";
  const minDeadline = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  return (
    <div>
      <H title="Projektdaten und Termine" sub={existing ? `Projekt: ${p.linkedProjectName ?? "–"}. Ergänzen Sie Termine und Beschreibung für diese Ausschreibung.` : "Die genaue Adresse wird nur eingeladenen bzw. freigeschalteten Anbietern angezeigt, sofern Sie das so festlegen."} />
      <div className="grid gap-4 md:grid-cols-2">
        {!existing && <>
          <Field label="Projektname" required className="md:col-span-2"><Input value={pr.name ?? ""} onChange={(e) => set("name", e.target.value)} placeholder="z. B. Büroumbau 3. OG" /></Field>
          <Field label="Straße und Hausnummer"><Input value={pr.street ?? ""} onChange={(e) => set("street", e.target.value)} /></Field>
          <div className="grid grid-cols-[120px_1fr] gap-3">
            <Field label="PLZ" required error={pr.postalCode && !/^\d{5}$/.test(pr.postalCode) ? "5 Ziffern" : null}><Input inputMode="numeric" maxLength={5} value={pr.postalCode ?? ""} onChange={(e) => set("postalCode", e.target.value.replace(/\D/g, ""))} /></Field>
            <Field label="Ort" required><Input value={pr.city ?? ""} onChange={(e) => set("city", e.target.value)} /></Field>
          </div>
          <Field label="Anzahl Einheiten"><Input inputMode="numeric" value={pr.units ?? ""} onChange={(e) => set("units", e.target.value ? Number(e.target.value.replace(/\D/g, "")) : null)} /></Field>
          <Field label="Bauherr / Auftraggeber (Name)"><Input value={pr.clientName ?? ""} onChange={(e) => set("clientName", e.target.value)} /></Field>
          <Field label="Architekt / Planer"><Input value={pr.architectName ?? ""} onChange={(e) => set("architectName", e.target.value)} /></Field>
          <Field label="Bauleitung"><Input value={pr.siteManagerName ?? ""} onChange={(e) => set("siteManagerName", e.target.value)} /></Field>
          <Field label="Ansprechpartner für Bieter"><Input value={pr.contactName ?? ""} onChange={(e) => set("contactName", e.target.value)} /></Field>
        </>}
        <Field label="Angebotsfrist" required hint="Bis wann sollen Angebote eingehen?"><Input type="date" min={minDeadline} value={pr.bidDeadline?.slice(0, 10) ?? ""} onChange={(e) => set("bidDeadline", e.target.value ? `${e.target.value}T18:00:00` : undefined)} /></Field>
        <Field label="Besichtigungstermin" hint="optional, z. B. „nach Vereinbarung“"><Input value={pr.siteVisit ?? ""} onChange={(e) => set("siteVisit", e.target.value)} /></Field>
        <Field label="Ausführung ab"><Input type="date" value={pr.executionStart ?? ""} onChange={(e) => set("executionStart", e.target.value)} /></Field>
        <Field label="Ausführung bis"><Input type="date" min={pr.executionStart || undefined} value={pr.executionEnd ?? ""} onChange={(e) => set("executionEnd", e.target.value)} /></Field>
        <Field label="Geschätztes Auftragsvolumen (netto, €)" hint="optional; ohne Angabe wird – falls vorhanden – die LV-Kostenschätzung verwendet"><Input inputMode="decimal" value={pr.estimatedVolume ?? ""} onChange={(e) => set("estimatedVolume", e.target.value)} placeholder="z. B. 75.000" /></Field>
        <Field label="Beschreibung für Anbieter" className="md:col-span-2"><Textarea rows={5} value={pr.description ?? ""} onChange={(e) => set("description", e.target.value)} placeholder="Was ist zu tun, Besonderheiten der Baustelle, Zugang, Logistik …" /></Field>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Schritt: Unterlagen
function StepDocuments({ p }: { p: Props }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const ref = useRef<HTMLFormElement>(null);
  const submit = async (fd: FormData) => {
    setBusy(true); setMsg(null);
    const r = await uploadDraftDocumentAction(p.draft.id, fd);
    setBusy(false);
    setMsg(r.ok ? { ok: true, text: "Hochgeladen." } : { ok: false, text: r.error });
    if (r.ok) { ref.current?.reset(); router.refresh(); }
  };
  return (
    <div>
      <H title="Pläne, Fotos und Unterlagen" sub="Grundrisse, Fotos, Brandschutzkonzept oder ein vorhandenes LV. Unterlagen sind nie öffentlich, sondern nur für angemeldete, berechtigte Anbieter sichtbar." />
      <form ref={ref} action={submit} className="rounded-lg border border-dashed border-border-strong bg-surface p-5">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Dateien" hint={`max. 20 MB je Datei · ${p.acceptedExt.join(", ")}`} className="min-w-64 flex-1"><input type="file" name="file" multiple required accept={p.acceptedExt.map((e) => `.${e}`).join(",")} className="block w-full text-sm" /></Field>
          <Field label="Kategorie"><Select name="category" defaultValue="grundriss">{p.docCategories.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
          <Field label="Für Bieter sichtbar"><Select name="shared" defaultValue="yes"><option value="yes">Ja</option><option value="no">Nein, nur intern</option></Select></Field>
          <Button type="submit" disabled={busy}><Upload className="h-4 w-4" /> {busy ? "Lädt …" : "Hochladen"}</Button>
        </div>
        {msg && <p className={cn("mt-2 text-sm", msg.ok ? "text-ok" : "text-bad")}>{msg.text}</p>}
      </form>
      <ul className="mt-4 divide-y divide-border rounded-lg border border-border bg-surface">
        {p.docs.length === 0 && <li className="px-4 py-3 text-sm text-ink-3">Noch keine Unterlagen.</li>}
        {p.docs.map((d) => (
          <li key={d.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
            <FileText className="h-4 w-4 text-ink-3" />
            <a href={`/api/dokumente/${d.id}`} className="min-w-0 flex-1 truncate text-brand hover:underline">{d.name}</a>
            <span className="text-xs text-ink-3">{p.docCategories.find((c) => c[0] === d.category)?.[1]}</span>
            {!d.sharedWithBidders && <Badge>intern</Badge>}
            <button aria-label="Löschen" className="text-ink-3 hover:text-bad" onClick={async () => { await deleteDocumentAction(d.id); router.refresh(); }}><Trash2 className="h-4 w-4" /></button>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-ink-3">Automatische Auswertung von Plänen (Mengen aus Grundrissen) ist <b>noch nicht verfügbar</b>.</p>
    </div>
  );
}

// ------------------------------------------------------------------ Schritt: LV
function StepBoq({ p, flush }: { p: Props; flush: () => Promise<boolean> }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const gen = async (replace: boolean) => {
    setBusy(true); setErr(null);
    await flush();
    const r = await generateBoqAction(p.draft.id, replace);
    setBusy(false);
    if (!r.ok) setErr(r.error); else router.refresh();
  };
  const b = p.boq;
  return (
    <div>
      <H title="Leistungsverzeichnis" sub="Das LV wird aus Ihren Antworten erzeugt. Sie können jede Position prüfen, ändern, ergänzen oder löschen – oder ein vorhandenes LV per Excel einfügen." />
      {!b && (
        <div className="rounded-lg border border-border bg-surface p-5">
          <p className="text-sm text-ink-2">Noch kein LV vorhanden.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={() => gen(false)} disabled={busy}>{busy ? "Wird erstellt …" : "LV aus Antworten erstellen"}</Button>
          </div>
        </div>
      )}
      {b && (
        <div className="space-y-4">
          {b.stale && <Alert tone="warn" title="Antworten geändert">Sie haben Antworten nach dem Erstellen des LV geändert. <button className="underline" onClick={() => gen(true)} disabled={busy}>LV neu erstellen</button> (manuelle Änderungen gehen dabei verloren) oder Positionen im Editor anpassen.</Alert>}
          <div className="flex flex-wrap items-center gap-4 rounded-lg border border-border bg-surface p-4 text-sm">
            <span><b>{b.itemCount}</b> Positionen in <b>{b.sectionCount}</b> Titeln</span>
            <span>Kostenschätzung: <b>{b.estimateCents != null ? formatEUR(b.estimateCents) : "nicht vollständig"}</b></span>
            <span className="ml-auto flex gap-2">
              <LinkButton href={`/app/lv/${b.id}?zurueck=/app/neu/${p.draft.id}?schritt=boq`} onClick={() => void flush()}>LV bearbeiten</LinkButton>
              <Button variant="secondary" onClick={() => gen(false)} disabled={busy}>Positionen aus Antworten ergänzen</Button>
            </span>
          </div>
          <div className="overflow-x-auto rounded-lg border border-border bg-surface">
            <table className="w-full text-sm">
              <thead className="bg-subtle text-left text-xs text-ink-2"><tr><th className="px-3 py-2">OZ</th><th className="px-3 py-2">Kurztext</th><th className="px-3 py-2 text-right">Menge</th><th className="px-3 py-2">Einheit</th><th className="px-3 py-2">Herkunft</th></tr></thead>
              <tbody className="divide-y divide-border">
                {b.preview.map((i) => (
                  <tr key={i.ordinal + i.shortText} className={Number(i.quantity) <= 0 ? "bg-warn-soft" : ""}>
                    <td className="px-3 py-1.5 font-mono text-xs">{i.ordinal}</td><td className="px-3 py-1.5">{i.shortText}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{formatQty(i.quantity)}</td><td className="px-3 py-1.5">{i.unit}</td><td className="px-3 py-1.5"><SourceBadge source={i.quantitySource} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {b.itemCount > b.preview.length && <p className="border-t border-border px-3 py-2 text-xs text-ink-3">… und {b.itemCount - b.preview.length} weitere Positionen im Editor.</p>}
          </div>
        </div>
      )}
      {err && <p className="mt-2 text-sm text-bad">{err}</p>}
    </div>
  );
}

// ------------------------------------------------------------------ Schritt: Bedingungen
function StepTerms({ data, update }: { data: DraftData; update: U }) {
  const t = data.terms ?? {};
  const set = (k: string, v: unknown) => update("terms", { ...t, [k]: v, ...(k !== "confirmed" ? { confirmed: false } : {}) });
  return (
    <div>
      <H title="Vertrags- und Zahlungsbedingungen" sub="Diese Bedingungen sehen alle Anbieter. Sie werden Bestandteil des Auftrags." />
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Vertragsart"><Select value={t.contractType ?? "unit_price"} onChange={(e) => set("contractType", e.target.value)}>{Object.entries(CONTRACT_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
        <Field label="Material"><Select value={t.materialIncluded === false ? "no" : "yes"} onChange={(e) => set("materialIncluded", e.target.value === "yes")}><option value="yes">Lieferung und Montage durch Auftragnehmer</option><option value="no">Material stellt Auftraggeber</option></Select></Field>
        <Field label="Vertragsgrundlage" hint="z. B. VOB/B, BGB-Werkvertrag"><Input value={t.contractBasis ?? "VOB/B"} onChange={(e) => set("contractBasis", e.target.value)} /></Field>
        <Field label="Zahlungsziel (Tage)"><Input inputMode="numeric" value={t.paymentTermsDays ?? 30} onChange={(e) => set("paymentTermsDays", Number(e.target.value.replace(/\D/g, "")) || 0)} /></Field>
        <Field label="Abschlagszahlungen"><Select value={t.progressPayments === false ? "no" : "yes"} onChange={(e) => set("progressPayments", e.target.value === "yes")}><option value="yes">Ja, nach Baufortschritt</option><option value="no">Nein, Schlussrechnung</option></Select></Field>
        <Field label="Sicherheitseinbehalt (%)" hint="üblich 5 % bei Abschlagsrechnungen"><Input inputMode="decimal" value={t.retentionPct ?? ""} onChange={(e) => set("retentionPct", e.target.value)} placeholder="z. B. 5" /></Field>
        <Field label="Skonto (%)"><Input inputMode="decimal" value={t.discountPct ?? ""} onChange={(e) => set("discountPct", e.target.value)} placeholder="z. B. 2" /></Field>
        <Field label="Skontofrist (Tage)"><Input inputMode="numeric" value={t.discountDays ?? ""} onChange={(e) => set("discountDays", e.target.value ? Number(e.target.value.replace(/\D/g, "")) : undefined)} /></Field>
        <Field label="Gewährleistung (Monate)"><Input inputMode="numeric" value={t.warrantyMonths ?? 60} onChange={(e) => set("warrantyMonths", Number(e.target.value.replace(/\D/g, "")) || 0)} /></Field>
        <Field label="Versicherungsnachweise"><Input value={t.insuranceRequirements ?? ""} onChange={(e) => set("insuranceRequirements", e.target.value)} placeholder="z. B. Betriebshaftpflicht mind. 3 Mio. €" /></Field>
        <Field label="Qualifikationsanforderungen" className="md:col-span-2"><Input value={t.qualificationRequirements ?? ""} onChange={(e) => set("qualificationRequirements", e.target.value)} placeholder="z. B. Meisterbetrieb, Referenzen vergleichbarer Größe" /></Field>
        <Field label="Weitere Bedingungen" className="md:col-span-2"><Textarea value={t.otherTerms ?? ""} onChange={(e) => set("otherTerms", e.target.value)} /></Field>
      </div>
      <label className="mt-5 flex items-start gap-2 rounded-lg border border-border bg-surface p-4 text-sm">
        <input type="checkbox" className="mt-0.5" checked={!!t.confirmed} onChange={(e) => update("terms", { ...t, confirmed: e.target.checked }, true)} />
        <span>Ich habe die Bedingungen geprüft und bestätige sie für diese Ausschreibung.</span>
      </label>
    </div>
  );
}

// ------------------------------------------------------------------ Schritt: Veröffentlichung
function StepPublication({ p, data, update }: { p: Props; data: DraftData; update: U }) {
  const pub = data.publication ?? {};
  const vis = data.visibility ?? {};
  const setP = (k: string, v: unknown) => update("publication", { ...pub, [k]: v });
  const setV = (k: string, v: unknown) => update("visibility", { ...vis, [k]: v });
  return (
    <div>
      <H title="Wer soll die Ausschreibung sehen?" sub="Sie entscheiden, ob die Ausschreibung im Marktplatz erscheint oder nur eingeladene Betriebe sie sehen." />
      <div className="grid gap-2 sm:grid-cols-2">
        {Object.entries(VISIBILITY).map(([k, [l, s]]) => <Choice key={k} selected={pub.mode === k} onClick={() => setP("mode", k)} title={l} sub={s} />)}
      </div>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <Field label="Betriebe per E-Mail einladen" hint="Mehrere Adressen durch Komma oder Zeilenumbruch trennen. In dieser Umgebung werden keine E-Mails versendet; Einladungen landen im Postausgang (Demo)." className="md:col-span-2">
          <Textarea value={pub.inviteEmails ?? ""} onChange={(e) => setP("inviteEmails", e.target.value)} placeholder="angebot@trockenbau-beispiel.de" />
        </Field>
        <label className="flex items-start gap-2 text-sm md:col-span-2"><input type="checkbox" className="mt-0.5" checked={!!pub.inviteRecommended} onChange={(e) => setP("inviteRecommended", e.target.checked)} />
          <span>Die 5 am besten passenden Betriebe automatisch einladen<span className="block text-xs text-ink-2">{p.matchingContractors} Betrieb(e) im Netzwerk mit passendem Gewerk. Die Auswahl erfolgt nach einem nachvollziehbaren Score (Gewerk, Entfernung, Auftragsgröße, Kapazität, Qualifikation).</span></span></label>
      </div>
      <h2 className="mb-2 mt-6 text-sm font-semibold">Sichtbarkeit von Angaben im Marktplatz</h2>
      <div className="space-y-2 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={!!vis.showExactAddress} onChange={(e) => setV("showExactAddress", e.target.checked)} /> Genaue Adresse anzeigen (sonst nur PLZ-Bereich und Ort)</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={vis.showClientName ?? true} onChange={(e) => setV("showClientName", e.target.checked)} /> Unternehmensnamen des Auftraggebers anzeigen</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={!!vis.showBudget} onChange={(e) => setV("showBudget", e.target.checked)} /> Geschätztes Volumen anzeigen</label>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Schritt: Prüfen & veröffentlichen
function StepReview({ p, data, flush, go }: { p: Props; data: DraftData; flush: () => Promise<boolean>; go: (k: StepKey) => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const c = p.completeness;
  const stepFor: Record<string, StepKey> = { kind: "kind", property: "kind", trades: "trades", questions: "questions", unknowns: "questions", project: "details", deadline: "details", period: "details", documents: "documents", boq: "boq", quantities: "boq", terms: "terms", publication: "publication" };
  const tradeNames = useMemo(() => (data.tradeIds ?? []).map((id) => p.trades.find((t) => t.id === id)?.name).filter(Boolean), [data.tradeIds, p.trades]);
  const publish = async (asDraft: boolean) => {
    setBusy(true); setErr(null);
    await flush();
    const r = await publishDraftAction(p.draft.id, asDraft);
    setBusy(false);
    if (!r.ok) return setErr(r.error);
    const ids = r.data as string[];
    router.push(ids.length === 1 ? `/app/ausschreibungen/${ids[0]}?neu=1` : "/app/ausschreibungen?neu=1");
  };
  const pr = data.project ?? {};
  return (
    <div>
      <H title="Prüfen und veröffentlichen" />
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <div className="rounded-lg border border-border bg-surface p-4">
            <h2 className="font-semibold">Vorschau für Anbieter</h2>
            <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              <div><dt className="text-ink-3">Projekt</dt><dd>{data.projectMode === "existing" ? p.linkedProjectName : pr.name || "–"}</dd></div>
              <div><dt className="text-ink-3">Ort</dt><dd>{data.projectMode === "existing" ? "aus Projekt" : `${pr.postalCode ?? ""} ${pr.city ?? ""}`}</dd></div>
              <div><dt className="text-ink-3">Gewerke</dt><dd>{tradeNames.join(", ") || "–"}</dd></div>
              <div><dt className="text-ink-3">Angebotsfrist</dt><dd>{pr.bidDeadline ? new Date(pr.bidDeadline).toLocaleDateString("de-DE") : "–"}</dd></div>
              <div><dt className="text-ink-3">Ausführung</dt><dd>{pr.executionStart ? `${new Date(pr.executionStart).toLocaleDateString("de-DE")}${pr.executionEnd ? ` – ${new Date(pr.executionEnd).toLocaleDateString("de-DE")}` : ""}` : "–"}</dd></div>
              <div><dt className="text-ink-3">Leistungsverzeichnis</dt><dd>{p.boq ? `${p.boq.itemCount} Positionen` : "–"}</dd></div>
              <div><dt className="text-ink-3">Sichtbarkeit</dt><dd>{data.publication?.mode ? VISIBILITY[data.publication.mode]?.[0] : "–"}</dd></div>
              <div><dt className="text-ink-3">Vertrag</dt><dd>{CONTRACT_TYPES[data.terms?.contractType ?? "unit_price"]}, {data.terms?.contractBasis ?? "VOB/B"}</dd></div>
            </dl>
            {pr.description && <p className="mt-3 whitespace-pre-line text-sm text-ink-2">{pr.description}</p>}
            {c.unknown > 0 && <p className="mt-3 text-xs text-warn">{c.unknown} Angabe(n) sind als „noch nicht bekannt“ markiert und werden Anbietern so angezeigt.</p>}
          </div>
          {(data.tradeIds?.length ?? 0) > 1 && <Alert tone="info">Es werden {data.tradeIds!.length} Ausschreibungen erstellt – eine je Gewerk, alle im selben Projekt.</Alert>}
          {err && <Alert tone="bad">{err}</Alert>}
          {p.draft.status === "in_progress" && (
            <div className="flex flex-wrap gap-2">
              {!confirm ? <Button size="lg" onClick={() => setConfirm(true)} disabled={busy || c.blocking.length > 0}>Ausschreibung veröffentlichen</Button> : (
                <div className="w-full rounded-lg border border-brand bg-brand-soft p-4 text-sm">
                  <p><b>Veröffentlichen bestätigen.</b> Die Ausschreibung wird {data.publication?.mode === "public" || data.publication?.mode === "mixed" ? "im Marktplatz für angemeldete Betriebe sichtbar" : "nur für eingeladene Betriebe sichtbar"}. Das LV ist danach eingefroren; Änderungen erfolgen über Ergänzungen. In dieser Umgebung werden keine E-Mails versendet.</p>
                  <div className="mt-3 flex gap-2"><Button onClick={() => publish(false)} disabled={busy}>{busy ? "Wird veröffentlicht …" : "Jetzt veröffentlichen"}</Button><Button variant="ghost" onClick={() => setConfirm(false)}>Abbrechen</Button></div>
                </div>
              )}
              {!confirm && <Button size="lg" variant="secondary" onClick={() => publish(true)} disabled={busy}>Als Entwurf anlegen (nicht veröffentlichen)</Button>}
            </div>
          )}
        </div>
        <aside className="rounded-lg border border-border bg-surface p-4">
          <div className="flex items-center justify-between"><h2 className="font-semibold">Vollständigkeit</h2><b className="text-lg">{c.score} %</b></div>
          <div className="mt-2"><Progress value={c.score} tone={c.score >= 80 ? "ok" : c.score >= 50 ? "warn" : "bad"} /></div>
          <ul className="mt-4 space-y-2 text-sm">
            {c.checks.map((x) => (
              <li key={x.key} className="flex items-start gap-2">
                {x.ok ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-ok" /> : <CircleAlert className={cn("mt-0.5 h-4 w-4 shrink-0", x.severity === "required" ? "text-bad" : "text-warn")} />}
                <span className="min-w-0">
                  <button className="text-left hover:underline" onClick={() => stepFor[x.key] && go(stepFor[x.key])}>{x.label}</button>
                  {x.severity === "recommended" && !x.ok && <span className="text-xs text-ink-3"> (empfohlen)</span>}
                  {x.hint && !x.ok && <span className="block text-xs text-ink-2">{x.hint}</span>}
                </span>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </div>
  );
}
