"use client";
import { useActionState, useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronLeft, ChevronRight, FileText, ImageIcon, Lock, Search, Sparkles, Trash2, Upload, X } from "lucide-react";
import {
  guestCheckAction, guestClaimAsUserAction, guestLoginAction, guestRegisterAction, guestRemoveFileAction, guestRestartAction, guestSaveAction,
  guestAiDraftAction, guestOwnAiImportAction, guestUploadAction,
} from "@/app/actions/guest";
import { visibleQuestions, questionnaireCompleteness, validateAnswers, pruneAnswers, UNKNOWN, type Question } from "@/modules/questionnaire/engine";
import type { GuestData } from "@/modules/guest/service";
import { Alert, Badge, Button, Field, Input, Select, Textarea, Progress } from "@/components/ui";
import { SubmitButton } from "@/components/forms";
import { Choice, QuestionField } from "@/components/QuestionField";
import { PROJECT_KINDS, PROPERTY_TYPES, label } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { ownAiPrompt } from "@/modules/ai/extract";

type StepKey = "leistung" | "fragen" | "beschreibung" | "termin" | "ort" | "konto";
const STEPS: { key: StepKey; title: string }[] = [
  { key: "leistung", title: "Leistung" }, { key: "fragen", title: "Details" }, { key: "beschreibung", title: "Beschreibung" },
  { key: "termin", title: "Termin" }, { key: "ort", title: "Ort" }, { key: "konto", title: "Abschicken" },
];
type Trade = { id: string; key: string; name: string; parentId: string | null; categoryId: string; keywords: string[]; hasQuestionnaire: boolean };
type Pkg = { key: string; name: string; description: string; tradeIds: string[] };
type QN = { tradeId: string; tradeName: string; generic: boolean; questions: Question[] };
type Props = {
  initialStep: StepKey; data: GuestData; categories: { id: string; name: string }[]; trades: Trade[]; questionnaires: QN[];
  matching: number; timings: [string, string, string][]; maxFiles: number; maxTrades: number; packages: Pkg[]; aiReal: boolean; openAi: boolean; loggedInAs: string | null; limitError: boolean; linkError?: boolean; fromAssistant?: boolean;
};
type U = <K extends keyof GuestData>(k: K, v: GuestData[K]) => void;

/** Gleiche Regel wie serverseitig: keine Kontaktdaten in der öffentlichen Beschreibung. */
function aiOpenCount(d: GuestData) {
  return Object.values(d.sources ?? {}).reduce((n, m) => n + Object.values(m).filter((v) => v === "ai_suggested").length, 0);
}

function looksLikeContact(t: string) {
  if (/[\w.+-]+@[\w-]+\.[\w.-]+/.test(t)) return true;
  const d = t.replace(/[\s/()+.-]/g, " ").match(/\d[\d ]{8,}\d/g) ?? [];
  return d.some((x) => x.replace(/ /g, "").length >= 9 && /^(0|49)/.test(x.replace(/ /g, "")));
}

export function GuestWizard(p: Props) {
  const router = useRouter();
  const [step, setStep] = useState<StepKey>(p.initialStep);
  const [data, setData] = useState<GuestData>(p.data);
  const [save, setSave] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [stepErr, setStepErr] = useState<string | null>(null);
  const pending = useRef<Partial<GuestData>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const idx = STEPS.findIndex((s) => s.key === step);

  // Serverdaten (z. B. neue Fragenkataloge nach Gewerkewahl) übernehmen, ohne lokale Eingaben zu verlieren
  useEffect(() => { setData((d) => ({ ...p.data, ...d, files: p.data.files })); }, [p.data]);

  const flush = useCallback(async (nextStep?: StepKey) => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const patch = pending.current; pending.current = {};
    if (!Object.keys(patch).length && !nextStep) return true;
    setSave("saving");
    const r = await guestSaveAction(patch, nextStep);
    if (!r.ok) { setSave("error"); setSaveErr(r.error); return false; }
    setSave("saved"); setSaveErr(null); return true;
  }, []);

  const update: U = useCallback((k, v) => {
    setData((d) => ({ ...d, [k]: v }));
    pending.current = { ...pending.current, [k]: v };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { void flush(); }, 600);
  }, [flush]);

  const go = async (k: StepKey) => {
    setStepErr(null);
    const ok = await flush(k);
    if (!ok) return;
    setStep(k);
    window.scrollTo({ top: 0 });
  };

  const tradesChanged = async (ids: string[]) => {
    update("tradeIds", ids);
    await flush();
    router.refresh();
  };

  const canLeave = (): string | null => {
    if (step === "leistung" && !data.tradeIds?.length) return "Bitte wählen Sie mindestens eine Leistung.";
    if (step === "fragen") {
      if (aiOpenCount(data)) return "Bitte bestätigen Sie die KI-Vorschläge (Schaltfläche oben) oder ändern Sie die markierten Werte.";
      for (const qn of p.questionnaires) {
        const issues = validateAnswers(qn.questions, pruneAnswers(qn.questions, data.answers?.[qn.tradeId] ?? {}));
        if (issues.length) { const q = qn.questions.find((x) => x.key === issues[0].key); return `${qn.tradeName}: „${q?.label ?? issues[0].key}“ – ${issues[0].message}`; }
      }
    }
    if (step === "beschreibung") {
      const t = data.job?.description?.trim() ?? "";
      if (t.length < 20) return "Bitte beschreiben Sie den Auftrag in mindestens 20 Zeichen.";
      if (looksLikeContact(`${data.job?.title ?? ""} ${t}`)) return "Bitte keine E-Mail-Adressen oder Telefonnummern in die Beschreibung schreiben.";
    }
    if (step === "termin") {
      if (!data.timing?.when) return "Bitte wählen Sie einen Zeitraum.";
      if (data.timing.when === "date" && !data.timing.startDate) return "Bitte ein Startdatum angeben.";
    }
    if (step === "ort") {
      if (!/^\d{5}$/.test(data.place?.postalCode ?? "")) return "Bitte eine fünfstellige Postleitzahl angeben.";
      if (!data.place?.city?.trim()) return "Bitte den Ort angeben.";
    }
    return null;
  };
  const next = () => {
    const e = canLeave(); if (e) { setStepErr(e); return; }
    // Weiter bestätigt die von der KI vorgeschlagenen Angaben dieses Schritts (Hinweis wird im Schritt angezeigt)
    if (data.aiPending?.includes(step)) update("aiPending", data.aiPending.filter((x) => x !== step));
    void go(STEPS[idx + 1].key);
  };
  const aiHere = step !== "fragen" && data.aiPending?.includes(step);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 md:py-12">
      <div className="mb-6">
        <div className="flex items-center justify-between gap-3 text-xs text-ink-3">
          <span>Schritt {idx + 1} von {STEPS.length}: <b className="text-ink-2">{STEPS[idx].title}</b></span>
          <span aria-live="polite">{save === "saving" ? "Speichert …" : save === "saved" ? "Entwurf gespeichert" : save === "error" ? <span className="text-bad">{saveErr}</span> : "Kostenlos und unverbindlich"}</span>
        </div>
        <div className="mt-2"><Progress value={Math.round(((idx + 1) / STEPS.length) * 100)} /></div>
        <ol className="mt-3 hidden gap-1 text-xs sm:flex">
          {STEPS.map((s, i) => (
            <li key={s.key} className="flex-1">
              <button type="button" disabled={i > idx} onClick={() => go(s.key)} className={cn("w-full rounded px-1 py-1 text-left", i === idx ? "font-medium text-brand" : i < idx ? "text-ink-2 hover:text-brand" : "text-ink-3")}>
                {i < idx ? <Check className="mr-1 inline h-3 w-3" /> : null}{s.title}
              </button>
            </li>
          ))}
        </ol>
      </div>

      {p.linkError && <div className="mb-4"><Alert tone="warn" title="Link ungültig">Dieser Link wurde bereits verwendet oder ist abgelaufen. Ein Link aus Claude oder ChatGPT funktioniert nur einmal und 7 Tage lang. Sie können Ihren Auftrag hier neu erstellen.</Alert></div>}
      {p.data.direct && <div className="mb-4"><Alert tone="info" title={`Direktanfrage an ${p.data.direct.name}`}>Ihr Auftrag wird nur diesem Betrieb angeboten und nicht öffentlich ausgeschrieben.</Alert></div>}
      {p.fromAssistant && <div className="mb-4"><Alert tone="info" title="Entwurf aus Ihrem KI-Assistenten">Alle Angaben, die Ihr Assistent übernommen hat, sind als KI-Vorschlag markiert. Bitte prüfen Sie jeden Schritt. Abgeschickt wird erst, wenn Sie am Ende selbst bestätigen.</Alert></div>}
      {p.limitError && <div className="mb-4"><Alert tone="warn">Zu viele neue Entwürfe von diesem Anschluss. Bitte setzen Sie Ihren bestehenden Entwurf fort.</Alert></div>}
      {p.loggedInAs && (
        <div className="mb-4"><Alert tone="info" title={`Sie sind angemeldet als ${p.loggedInAs}`}>
          Sie können diesen Entwurf jederzeit in Ihr Konto übernehmen und dort weiterbearbeiten.
          <form action={guestClaimAsUserAction} className="mt-2"><SubmitButton size="sm" variant="secondary">In mein Konto übernehmen</SubmitButton></form>
        </Alert></div>
      )}

      <div className="rounded-xl border border-border bg-surface p-5 shadow-card md:p-10">
        {aiHere && <div className="mb-5"><Alert tone="info" title="Von der KI vorgeschlagen">Diese Angaben stammen aus Ihrer Beschreibung. Bitte prüfen und bei Bedarf ändern. Mit „Weiter“ bestätigen Sie sie.</Alert></div>}
        {step === "leistung" && <StepTrade p={p} data={data} update={update} onTrades={tradesChanged} />}
        {step === "fragen" && <StepQuestions p={p} data={data} update={update} onBack={() => go("leistung")} />}
        {step === "beschreibung" && <StepDescription p={p} data={data} update={update} />}
        {step === "termin" && <StepTiming p={p} data={data} update={update} />}
        {step === "ort" && <StepPlace p={p} data={data} update={update} />}
        {step === "konto" && <StepAccount p={p} data={data} go={go} />}

        {stepErr && <p role="alert" className="mt-5 rounded-md bg-bad-soft px-3 py-2 text-sm text-bad">{stepErr}</p>}
        {step !== "konto" && (
          <div className="mt-8 flex items-center justify-between gap-3 border-t border-border pt-5">
            {idx > 0 ? <Button variant="ghost" onClick={() => go(STEPS[idx - 1].key)}><ChevronLeft className="h-4 w-4" /> Zurück</Button> : <span />}
            <Button onClick={next}>Weiter <ChevronRight className="h-4 w-4" /></Button>
          </div>
        )}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-3">
        <span className="flex items-center gap-1"><Lock className="h-3 w-3" /> Ihr Entwurf wird 30 Tage in diesem Browser gespeichert. Ohne Konto sieht ihn niemand.</span>
        <RestartButton />
      </div>
    </div>
  );
}

function RestartButton() {
  const [pending, start] = useTransition();
  const router = useRouter();
  const [ask, setAsk] = useState(false);
  if (!ask) return <button type="button" className="underline" onClick={() => setAsk(true)}>Neu beginnen</button>;
  return <span>Alle Eingaben verwerfen? <button type="button" disabled={pending} className="font-medium text-bad underline" onClick={() => start(async () => { await guestRestartAction(); setAsk(false); router.refresh(); window.location.assign("/auftrag-erstellen"); })}>Ja, verwerfen</button> · <button type="button" className="underline" onClick={() => setAsk(false)}>Abbrechen</button></span>;
}

const H = ({ title, sub }: { title: string; sub?: React.ReactNode }) => <div className="mb-6"><h1 className="text-[22px] font-semibold tracking-tight md:text-[28px]">{title}</h1>{sub && <p className="mt-2 text-[14.5px] text-ink-2">{sub}</p>}</div>;

// ------------------------------------------------------------------ 1. Leistung
function StepTrade({ p, data, update, onTrades }: { p: Props; data: GuestData; update: U; onTrades: (ids: string[]) => Promise<void> }) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const [ai, setAi] = useState(p.openAi && !data.tradeIds?.length);
  const selected = data.tradeIds ?? [];
  const [limitMsg, setLimitMsg] = useState<string | null>(null);
  const setIds = (ids: string[]) => {
    const uniq = [...new Set(ids)];
    if (uniq.length > p.maxTrades) { setLimitMsg(`Höchstens ${p.maxTrades} Leistungen je Auftrag. Bitte entfernen Sie zuerst andere.`); return; }
    setLimitMsg(null);
    void onTrades(uniq);
  };
  const toggle = (id: string) => setIds(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  /** Mehrere Leistungen auf einmal: sind alle schon gewählt, werden sie wieder entfernt. */
  const toggleMany = (ids: string[]) => setIds(ids.every((id) => selected.includes(id)) ? selected.filter((x) => !ids.includes(x)) : [...selected, ...ids]);
  const block = (catId: string) => p.trades.filter((t) => t.categoryId === catId && !t.parentId).map((t) => t.id);
  const hits = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s.length < 2) return [];
    return p.trades.filter((t) => t.name.toLowerCase().includes(s) || t.keywords.some((k) => k.toLowerCase().includes(s))).slice(0, 8);
  }, [q, p.trades]);
  return (
    <div>
      <H title="Welche Leistung brauchen Sie?" sub="Suchen Sie nach der Arbeit, wählen Sie eine Kategorie oder beschreiben Sie Ihr Vorhaben einfach in eigenen Worten." />
      <div className="mb-6 flex gap-1 rounded-lg bg-subtle p-1 text-sm" role="tablist">
        <button type="button" role="tab" aria-selected={!ai} onClick={() => setAi(false)} className={cn("flex-1 rounded-md px-3 py-2", !ai ? "bg-surface font-medium shadow-xs" : "text-ink-2")}>Leistung auswählen</button>
        <button type="button" role="tab" aria-selected={ai} onClick={() => setAi(true)} className={cn("flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-2", ai ? "bg-surface font-medium shadow-xs" : "text-ink-2")}><Sparkles className="h-4 w-4" /> Mit KI beschreiben</button>
      </div>
      {ai ? <AiDraft p={p} data={data} /> : <>
      {selected.length > 0 && (
        <div className="mb-5">
        <div className="mb-2 text-[13px] text-ink-2">{selected.length === 1 ? "1 Leistung gewählt" : `${selected.length} Leistungen gewählt`}</div>
        <div className="flex flex-wrap gap-2" aria-label="Ausgewählte Leistungen">
          {selected.map((id) => { const t = p.trades.find((x) => x.id === id); return t && (
            <span key={id} className="inline-flex items-center gap-1 rounded-full border border-brand bg-brand-soft px-3 py-1 text-sm text-brand">
              {t.name}<button type="button" aria-label={`${t.name} entfernen`} onClick={() => toggle(id)}><X className="h-3.5 w-3.5" /></button>
            </span>
          ); })}
        </div>
        {selected.length > 1 && (
          <fieldset className="mt-4">
            <legend className="mb-2 text-sm font-medium">Wie möchten Sie die Leistungen vergeben?</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              <Choice selected={(data.award ?? "single") === "single"} onClick={() => update("award", "single")} title="Einzeln je Leistung" sub="Je Leistung eigene Angebote von Fachbetrieben. Mehr Auswahl, Sie koordinieren." />
              <Choice selected={data.award === "package"} onClick={() => update("award", "package")} title="Als Paket an einen Anbieter" sub="Ein Angebot für alles, z. B. von einem Generalunternehmer. Weniger Koordination." />
            </div>
          </fieldset>
        )}
        </div>
      )}
      {limitMsg && <p role="alert" className="mb-3 text-sm text-bad">{limitMsg}</p>}
      <div className="relative">
        <div className="flex items-center gap-2 rounded-md border border-border bg-surface px-3 shadow-xs focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/10">
          <Search className="h-4 w-4 text-ink-3" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="z. B. Trockenbau, Fliesen legen, Wände streichen" aria-label="Leistung suchen" className="h-12 w-full bg-transparent text-[15px] outline-none placeholder:text-ink-3" />
        </div>
        {hits.length > 0 && (
          <ul className="mt-1 overflow-hidden rounded-lg border border-border">
            {hits.map((t) => <li key={t.id}><button type="button" onClick={() => { toggle(t.id); setQ(""); }} className="flex w-full items-center justify-between px-3 py-2.5 text-left text-sm hover:bg-subtle">{t.name}{selected.includes(t.id) && <Check className="h-4 w-4 text-brand" />}</button></li>)}
          </ul>
        )}
        {q.trim().length >= 2 && !hits.length && <p className="mt-2 text-sm text-ink-2">Keine passende Leistung gefunden. Wählen Sie eine Kategorie oder beschreiben Sie Ihr Vorhaben unten.</p>}
      </div>

      {p.packages.length > 0 && <>
        <h2 className="mb-1 mt-7 text-sm font-medium">Pakete für typische Vorhaben</h2>
        <p className="mb-2 text-[13px] text-ink-3">Wählt mehrere Leistungen auf einmal. Einzelne können Sie danach wieder abwählen.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {p.packages.map((pk) => {
            const all = pk.tradeIds.every((id) => selected.includes(id));
            return <Choice key={pk.key} selected={all} onClick={() => toggleMany(pk.tradeIds)} title={pk.name} sub={pk.description} />;
          })}
        </div>
      </>}

      <h2 className="mb-1 mt-7 text-sm font-medium">Kategorien</h2>
      <p className="mb-2 text-[13px] text-ink-3">Öffnen Sie einen Bereich und haken Sie alle benötigten Leistungen an, auch aus mehreren Bereichen.</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {p.categories.filter((c) => p.trades.some((t) => t.categoryId === c.id)).map((c) => {
          const n = p.trades.filter((t) => t.categoryId === c.id && selected.includes(t.id)).length;
          return <Choice key={c.id} selected={cat === c.id} onClick={() => setCat(cat === c.id ? null : c.id)} title={c.name} sub={n ? `${n} gewählt` : `${p.trades.filter((t) => t.categoryId === c.id).length} Leistungen`} />;
        })}
      </div>
      {cat && (<>
        {(() => {
          const ids = block(cat); const all = ids.length > 0 && ids.every((id) => selected.includes(id));
          const name = p.categories.find((c) => c.id === cat)?.name ?? "";
          return (
            <label className={cn("mt-3 flex cursor-pointer items-center gap-2 rounded-lg border border-dashed p-3 text-sm font-medium", all ? "border-brand bg-brand-soft" : "border-border-strong")}>
              <input type="checkbox" checked={all} onChange={() => toggleMany(ids)} />
              <span className="flex-1">Ganzen Bereich „{name}“ wählen</span><span className="text-xs font-normal text-ink-3">{ids.length} Leistungen</span>
            </label>
          );
        })()}
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {p.trades.filter((t) => t.categoryId === cat).map((t) => (
            <label key={t.id} className={cn("flex cursor-pointer items-center gap-2 rounded-lg border p-3 text-sm", selected.includes(t.id) ? "border-brand bg-brand-soft" : "border-border")}>
              <input type="checkbox" checked={selected.includes(t.id)} onChange={() => toggle(t.id)} />
              <span className="flex-1">{t.name}</span>{t.hasQuestionnaire && <Badge tone="info">Detailfragen</Badge>}
            </label>
          ))}
        </div>
      </>)}

      </>}
    </div>
  );
}

function AiDraft({ p, data }: { p: Props; data: GuestData }) {
  const [text, setText] = useState(data.aiPrompt ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div>
      <Field label="Beschreiben Sie Ihr Vorhaben in eigenen Worten" hint="Zum Beispiel: „Im Dachgeschoss unseres Einfamilienhauses in 50667 Köln sollen zwei Trennwände, zusammen ca. 9 m lang, Raumhöhe 2,5 m, eingezogen werden. Am liebsten nächsten Monat.“">
        <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} maxLength={4000} aria-label="Vorhaben beschreiben" />
      </Field>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button disabled={pending || text.trim().length < 15} onClick={() => start(async () => {
          setErr(null);
          const r = await guestAiDraftAction(text);
          if (!r.ok) { setErr(r.error); return; }
          if (!r.data!.trades) { setErr("Dazu haben wir keine passende Leistung erkannt. Bitte wählen Sie die Leistung direkt aus."); return; }
          window.location.assign("/auftrag-erstellen");
        })}><Sparkles className="h-4 w-4" /> {pending ? "Entwurf wird erstellt …" : "Entwurf mit KI erstellen"}</Button>
        <span className="text-xs text-ink-3">{p.aiReal ? "Die KI füllt Leistung, Details, Termin und Ort vor. Sie prüfen alles, bevor etwas abgeschickt wird." : "Testbetrieb ohne KI-Anbieter: regelbasierte Erkennung von Leistungen, Maßen, PLZ und Termin. Sie prüfen alles vor dem Abschicken."}</span>
      </div>
      <p className="mt-2 text-xs text-ink-3">Bitte keine Namen, E-Mail-Adressen oder Telefonnummern eingeben. Fotos fügen Sie im Schritt „Beschreibung“ hinzu; eine automatische Bildauswertung ist noch nicht verfügbar.</p>
      {err && <p role="alert" className="mt-2 text-sm text-bad">{err}</p>}
      <OwnAiBox p={p} />
    </div>
  );
}

/** Alternative: das eigene ChatGPT/Claude stellt die Fragen, das Ergebnis wird hier eingefügt und geprüft. */
function OwnAiBox({ p }: { p: Props }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pasted, setPasted] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const prompt = useMemo(() => ownAiPrompt(p.trades), [p.trades]);
  const copy = async () => { try { await navigator.clipboard.writeText(prompt); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { setErr("Kopieren nicht möglich. Bitte die Anleitung unten markieren und kopieren."); } };
  return (
    <div className="mt-8 rounded-lg border border-border bg-bg p-4">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center justify-between gap-3 text-left">
        <span><span className="block text-sm font-medium">Lieber mit Ihrem eigenen ChatGPT oder Claude?</span><span className="block text-xs text-ink-2">Ihr KI-Assistent stellt Ihnen die Fragen, Sie fügen das Ergebnis hier ein.</span></span>
        <ChevronRight className={cn("h-4 w-4 shrink-0 text-ink-3 transition", open && "rotate-90")} />
      </button>
      {open && (
        <ol className="mt-4 space-y-4 text-sm">
          <li><div className="font-medium">1. Anleitung kopieren</div>
            <p className="mt-1 text-ink-2">Fügen Sie sie in einen neuen Chat in ChatGPT, Claude oder einem anderen KI-Assistenten ein und beantworten Sie dessen Fragen.</p>
            <div className="mt-2 flex flex-wrap items-center gap-2"><Button variant="secondary" size="sm" onClick={copy}>{copied ? "Kopiert ✓" : "Anleitung kopieren"}</Button>
              <a href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer" className="px-2 text-[13px] text-brand hover:underline">ChatGPT öffnen ↗</a>
              <a href="https://claude.ai/new" target="_blank" rel="noopener noreferrer" className="px-2 text-[13px] text-brand hover:underline">Claude öffnen ↗</a></div>
            <details className="mt-2"><summary className="cursor-pointer text-xs text-ink-3">Anleitung ansehen</summary><pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-md bg-subtle p-2 text-xs">{prompt}</pre></details>
          </li>
          <li><div className="font-medium">2. Ergebnis hier einfügen</div>
            <Textarea rows={4} className="mt-2 font-mono text-xs" value={pasted} onChange={(e) => setPasted(e.target.value)} aria-label="Ergebnis des KI-Assistenten" placeholder={"BAUPLATTFORM-AUFTRAG\n{\"leistungen\":[...], ...}"} />
            {err && <p role="alert" className="mt-1 text-xs text-bad">{err}</p>}
            <Button className="mt-2" size="sm" disabled={pending || pasted.trim().length < 10} onClick={() => start(async () => {
              setErr(null);
              const r = await guestOwnAiImportAction(pasted);
              if (!r.ok) { setErr(r.error); return; }
              window.location.assign("/auftrag-erstellen");
            })}>{pending ? "Wird übernommen …" : "Übernehmen und prüfen"}</Button>
            <p className="mt-2 text-xs text-ink-3">Alle übernommenen Angaben sind KI-Vorschläge. Sie prüfen und bestätigen jeden Schritt selbst.</p>
          </li>
        </ol>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ 2. Fragen
function StepQuestions({ p, data, update, onBack }: { p: Props; data: GuestData; update: U; onBack: () => void }) {
  const [active, setActive] = useState(p.questionnaires[0]?.tradeId);
  if (!p.questionnaires.length) return <div><H title="Details zum Auftrag" /><Alert tone="warn">Bitte wählen Sie zuerst eine Leistung. <button className="underline" onClick={onBack}>Zur Auswahl</button></Alert></div>;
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
      <H title={`Details: ${qn.tradeName}`} sub="Je genauer Ihre Angaben, desto genauer die Angebote. Was Sie nicht wissen, markieren Sie als „Noch nicht bekannt“." />
      {p.questionnaires.length > 1 && (
        <div className="mb-4 flex flex-wrap gap-1">
          {p.questionnaires.map((x) => { const c = questionnaireCompleteness(x.questions, data.answers?.[x.tradeId] ?? {}); return (
            <button key={x.tradeId} type="button" onClick={() => setActive(x.tradeId)} className={cn("rounded-md border px-3 py-1.5 text-sm", x.tradeId === qn.tradeId ? "border-brand bg-brand-soft text-brand" : "border-border")}>{x.tradeName} <span className="text-xs text-ink-3">{c.pct} %</span></button>
          ); })}
        </div>
      )}
      {aiOpenCount(data) > 0 && (
        <div className="mb-4"><Alert tone="info" title={`${aiOpenCount(data)} Angabe(n) von der KI vorgeschlagen`}>
          Die mit „KI-Vorschlag“ markierten Werte stammen aus Ihrer Beschreibung. Bitte prüfen Sie sie. Geänderte Werte gelten automatisch als bestätigt.
          <div className="mt-2"><Button size="sm" variant="secondary" onClick={() => {
            update("sources", Object.fromEntries(Object.entries(data.sources ?? {}).map(([tid, m]) => [tid, Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v === "ai_suggested" ? "confirmed" : v]))])));
            update("aiPending", (data.aiPending ?? []).filter((x) => x !== "fragen"));
          }}><Check className="h-4 w-4" /> Alle Vorschläge geprüft und bestätigt</Button></div>
        </Alert></div>
      )}
      <p className="mb-4 text-sm text-ink-2">{comp.answered} von {comp.total} Fragen beantwortet</p>
      <div className="space-y-4">
        {vis.map((q) => <QuestionField key={q.id} q={q} value={answers[q.key]} source={sources[q.key]} onChange={(v, s) => setAnswer(q.key, v, s)} />)}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ 3. Beschreibung und Fotos
function StepDescription({ p, data, update }: { p: Props; data: GuestData; update: U }) {
  const job = data.job ?? {};
  const desc = job.description ?? "";
  const contact = looksLikeContact(`${job.title ?? ""} ${desc}`);
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const files = data.files ?? [];
  return (
    <div>
      <H title="Beschreiben Sie Ihren Auftrag" sub="Was soll gemacht werden, in welchem Zustand ist es heute, gibt es Besonderheiten beim Zugang?" />
      <div className="space-y-4">
        <Field label="Titel (optional)" hint="Wird sonst automatisch erzeugt, z. B. „Trockenbau in Köln“.">
          <Input value={job.title ?? ""} maxLength={140} onChange={(e) => update("job", { ...job, title: e.target.value })} placeholder="z. B. Bad sanieren, 8 m²" />
        </Field>
        <Field label="Beschreibung" required hint={`${desc.trim().length} Zeichen, mindestens 20`}>
          <Textarea value={desc} rows={6} maxLength={5000} onChange={(e) => update("job", { ...job, description: e.target.value })}
            placeholder="Beispiel: Im Dachgeschoss sollen zwei Trennwände (je ca. 4 m lang) eingezogen werden. Parkplatz vor dem Haus, kein Aufzug, 3. OG." />
        </Field>
        {contact && <Alert tone="warn">Bitte keine E-Mail-Adressen oder Telefonnummern in die Beschreibung schreiben. Ihre Kontaktdaten erhalten nur Betriebe, die Sie selbst auswählen.</Alert>}
        <div>
          <div className="mb-2 text-[13px] font-medium">Fotos oder Pläne (optional)</div>
          <p className="mb-3 text-xs text-ink-2">Bis zu {p.maxFiles} Dateien, je max. 10 MB: JPG, PNG, WEBP oder PDF. Weitere Unterlagen können Sie nach dem Abschicken ergänzen.</p>
          {files.length > 0 && (
            <ul className="mb-3 divide-y divide-border rounded-md border border-border">
              {files.map((f) => (
                <li key={f.key} className="flex items-center gap-2 px-3 py-2 text-sm">
                  {f.mime === "application/pdf" ? <FileText className="h-4 w-4 text-ink-3" /> : <ImageIcon className="h-4 w-4 text-ink-3" />}
                  <span className="flex-1 truncate">{f.name}</span><span className="text-xs text-ink-3">{Math.max(1, Math.round(f.size / 1024))} KB</span>
                  <button type="button" aria-label={`${f.name} entfernen`} disabled={pending} onClick={() => start(async () => { const r = await guestRemoveFileAction(f.key); if (!r.ok) setErr(r.error); router.refresh(); })}><Trash2 className="h-4 w-4 text-ink-3 hover:text-bad" /></button>
                </li>
              ))}
            </ul>
          )}
          {files.length < p.maxFiles && (
            <label className={cn("flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-border-strong px-4 py-6 text-sm text-ink-2 hover:border-brand", pending && "opacity-50")}>
              <Upload className="h-4 w-4" /> {pending ? "Lädt hoch …" : "Dateien auswählen"}
              <input type="file" multiple accept=".jpg,.jpeg,.png,.webp,.pdf" className="sr-only" disabled={pending} aria-label="Fotos oder Pläne hochladen"
                onChange={(e) => { const fl = e.target.files; if (!fl?.length) return; const fd = new FormData(); for (const f of Array.from(fl)) fd.append("file", f); e.target.value = "";
                  start(async () => { setErr(null); const r = await guestUploadAction(fd); if (!r.ok) setErr(r.error); router.refresh(); }); }} />
            </label>
          )}
          {err && <p role="alert" className="mt-2 text-sm text-bad">{err}</p>}
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ 4. Termin
function StepTiming({ p, data, update }: { p: Props; data: GuestData; update: U }) {
  const t = data.timing ?? {};
  return (
    <div>
      <H title="Wann soll der Auftrag ausgeführt werden?" />
      <div className="grid gap-2 sm:grid-cols-2">
        {p.timings.map(([v, l, s]) => <Choice key={v} selected={t.when === v} onClick={() => update("timing", { ...t, when: v })} title={l} sub={s || undefined} />)}
      </div>
      {t.when === "date" && (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Beginn" required><Input type="date" value={t.startDate ?? ""} min={new Date().toISOString().slice(0, 10)} onChange={(e) => update("timing", { ...t, startDate: e.target.value })} /></Field>
          <Field label="Fertigstellung (optional)"><Input type="date" value={t.endDate ?? ""} min={t.startDate} onChange={(e) => update("timing", { ...t, endDate: e.target.value })} /></Field>
        </div>
      )}
      <p className="mt-5 text-xs text-ink-2">Betriebe können 14 Tage lang Angebote abgeben. Die Frist können Sie später ändern.</p>
    </div>
  );
}

// ------------------------------------------------------------------ 5. Ort
function StepPlace({ p, data, update }: { p: Props; data: GuestData; update: U }) {
  const pl = data.place ?? {};
  return (
    <div>
      <H title="Wo soll der Auftrag ausgeführt werden?" sub="Mit der Postleitzahl finden wir Betriebe in Ihrer Nähe." />
      <div className="grid gap-4 sm:grid-cols-[140px_1fr]">
        <Field label="PLZ" required><Input inputMode="numeric" autoComplete="postal-code" maxLength={5} value={pl.postalCode ?? ""} onChange={(e) => update("place", { ...pl, postalCode: e.target.value.replace(/\D/g, "").slice(0, 5) })} /></Field>
        <Field label="Ort" required><Input autoComplete="address-level2" value={pl.city ?? ""} onChange={(e) => update("place", { ...pl, city: e.target.value })} /></Field>
      </div>
      <div className="mt-4">
        <Field label="Straße und Hausnummer (optional)" hint="Wird nicht öffentlich angezeigt, sondern nur Betrieben, die Sie auswählen.">
          <Input autoComplete="street-address" value={pl.street ?? ""} onChange={(e) => update("place", { ...pl, street: e.target.value })} />
        </Field>
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label="Art der Immobilie"><Select value={pl.propertyType ?? ""} onChange={(e) => update("place", { ...pl, propertyType: e.target.value })}><option value="">Bitte wählen</option>{PROPERTY_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
        <Field label="Art des Vorhabens"><Select value={pl.projectKind ?? ""} onChange={(e) => update("place", { ...pl, projectKind: e.target.value })}><option value="">Bitte wählen</option>{PROJECT_KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
      </div>
      {p.matching > 0 && <p className="mt-5 text-sm text-ink-2">Auf der Plattform gibt es {p.matching} Betrieb{p.matching === 1 ? "" : "e"} für Ihre Leistung. Wer in Ihrer Region arbeitet, wird über Ihren Auftrag informiert.</p>}
    </div>
  );
}

// ------------------------------------------------------------------ 6. Zusammenfassung und Konto
function StepAccount({ p, data, go }: { p: Props; data: GuestData; go: (k: StepKey) => void }) {
  const [issues, setIssues] = useState<{ step: string; message: string }[] | null>(null);
  const [publish, setPublish] = useState(true);
  const [mode, setMode] = useState<"register" | "login">("register");
  useEffect(() => { void guestCheckAction().then((r) => setIssues(r.ok ? (r.data as { step: string; message: string }[]) : [{ step: "leistung", message: r.error }])); }, []);
  const tradeNames = (data.tradeIds ?? []).map((id) => p.trades.find((t) => t.id === id)?.name).filter(Boolean).join(", ");
  const timing = p.timings.find((t) => t[0] === data.timing?.when)?.[1];
  const answered = p.questionnaires.reduce((a, q) => a + questionnaireCompleteness(q.questions, data.answers?.[q.tradeId] ?? {}).answered, 0);
  const rows: [string, React.ReactNode, StepKey][] = [
    ["Leistung", tradeNames || "–", "leistung"],
    ...((data.tradeIds?.length ?? 0) > 1 ? [["Vergabe", data.award === "package" ? "Als Paket an einen Anbieter (eine Ausschreibung)" : "Einzeln je Leistung (je Leistung eine Ausschreibung)", "leistung"] as [string, React.ReactNode, StepKey]] : []),
    ["Details", `${answered} Angaben`, "fragen"],
    ["Beschreibung", <span key="d" className="line-clamp-3 whitespace-pre-line">{data.job?.title ? <b>{data.job.title}: </b> : null}{data.job?.description}</span>, "beschreibung"],
    ["Fotos/Pläne", data.files?.length ? `${data.files.length} Datei(en)` : "keine", "beschreibung"],
    ["Termin", timing ? `${timing}${data.timing?.when === "date" && data.timing.startDate ? ` ab ${new Date(data.timing.startDate).toLocaleDateString("de-DE")}` : ""}` : "–", "termin"],
    ["Ort", `${data.place?.postalCode ?? ""} ${data.place?.city ?? ""}${data.place?.propertyType ? ` · ${label(PROPERTY_TYPES, data.place.propertyType)}` : ""}`, "ort"],
  ];
  return (
    <div>
      <H title="Fast geschafft: prüfen und abschicken" sub="Zum Abschicken legen Sie ein kostenloses Konto an oder melden sich an. So können Betriebe Ihnen Angebote schicken und Sie behalten den Überblick." />
      <dl className="divide-y divide-border rounded-lg border border-border text-sm">
        {rows.map(([k, v, s]) => (
          <div key={k} className="flex gap-3 px-3 py-2.5"><dt className="w-28 shrink-0 text-ink-3">{k}</dt><dd className="min-w-0 flex-1">{v}</dd><button type="button" className="shrink-0 text-xs text-brand" onClick={() => go(s)}>Ändern</button></div>
        ))}
      </dl>
      {issues && issues.length > 0 && (
        <div className="mt-4"><Alert tone="warn" title="Bitte noch ergänzen">
          <ul className="list-disc pl-4">{issues.map((i) => <li key={i.message}><button type="button" className="text-left underline" onClick={() => go(i.step as StepKey)}>{i.message}</button></li>)}</ul>
        </Alert></div>
      )}

      <label className="mt-5 flex items-start gap-2 rounded-lg bg-subtle p-3 text-sm">
        <input type="checkbox" className="mt-0.5" checked={publish} onChange={(e) => setPublish(e.target.checked)} />
        <span><b>Auftrag direkt einstellen.</b> Passende Betriebe können 14 Tage lang Angebote abgeben. Es gelten Standardbedingungen (Einheitspreise, Zahlung 14 Tage nach Rechnung, Material inklusive), die Sie danach im Konto ändern können. Ohne Haken wird der Auftrag nur als Entwurf in Ihrem Konto gespeichert.</span>
      </label>

      <div className="mt-6 flex gap-1 rounded-lg bg-subtle p-1 text-sm" role="tablist">
        {([["register", "Neu hier: Konto anlegen"], ["login", "Schon registriert: Anmelden"]] as const).map(([m, l]) => (
          <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className={cn("flex-1 rounded-md px-3 py-2", mode === m ? "bg-surface font-medium shadow-xs" : "text-ink-2")}>{l}</button>
        ))}
      </div>
      <div className="mt-4">{mode === "register" ? <RegisterBox publish={publish} disabled={!!issues?.length} /> : <LoginBox publish={publish} disabled={!!issues?.length} />}</div>
      <ul className="mt-6 space-y-1 text-xs text-ink-2">
        <li className="flex gap-1.5"><Check className="h-3.5 w-3.5 text-ok" /> Kostenlos und unverbindlich, Sie entscheiden, wen Sie beauftragen.</li>
        <li className="flex gap-1.5"><Check className="h-3.5 w-3.5 text-ok" /> Ihre Adresse und Telefonnummer sehen nur Betriebe, die Sie auswählen.</li>
        <li className="flex gap-1.5"><Check className="h-3.5 w-3.5 text-ok" /> Kein E-Mail-Versand im Demobetrieb: Benachrichtigungen erscheinen im Konto.</li>
      </ul>
    </div>
  );
}

function RegisterBox({ publish, disabled }: { publish: boolean; disabled: boolean }) {
  const [state, action] = useActionState(guestRegisterAction, undefined);
  const [type, setType] = useState<"private" | "business">("private");
  const fe = state?.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-4">
      {publish && <input type="hidden" name="publish" value="on" />}
      <input type="hidden" name="customerType" value={type} />
      <div className="grid grid-cols-2 gap-2">
        <Choice selected={type === "private"} onClick={() => setType("private")} title="Privat" sub="Eigenheim, Wohnung" />
        <Choice selected={type === "business"} onClick={() => setType("business")} title="Gewerblich" sub="Unternehmen, Verwaltung, Bauträger" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Vor- und Nachname" error={fe.name} required><Input name="name" autoComplete="name" /></Field>
        {type === "business" && <Field label="Firma" error={fe.company} required><Input name="company" autoComplete="organization" /></Field>}
        <Field label="E-Mail" error={fe.email} required><Input name="email" type="email" autoComplete="email" /></Field>
        <Field label="Telefon (optional)" error={fe.phone} hint="Nur für Betriebe, die Sie auswählen."><Input name="phone" type="tel" autoComplete="tel" /></Field>
        <Field label="Passwort" error={fe.password} hint="Mindestens 10 Zeichen" required><Input name="password" type="password" autoComplete="new-password" /></Field>
      </div>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="privacy" className="mt-1" /><span>Ich habe die Datenschutzhinweise gelesen und stimme der Verarbeitung meiner Daten zur Nutzung der Plattform zu.</span></label>
      {fe.privacy && <p className="text-xs text-bad">{fe.privacy}</p>}
      {state?.error && <p role="alert" className="rounded-md bg-bad-soft px-3 py-2 text-sm text-bad">{state.error}</p>}
      <SubmitButton className="w-full" disabled={disabled}>{publish ? "Konto anlegen und Auftrag einstellen" : "Konto anlegen und Entwurf speichern"}</SubmitButton>
    </form>
  );
}

function LoginBox({ publish, disabled }: { publish: boolean; disabled: boolean }) {
  const [state, action] = useActionState(guestLoginAction, undefined);
  return (
    <form action={action} className="space-y-4">
      {publish && <input type="hidden" name="publish" value="on" />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="E-Mail" required><Input name="email" type="email" autoComplete="email" /></Field>
        <Field label="Passwort" required><Input name="password" type="password" autoComplete="current-password" /></Field>
      </div>
      {state?.error && <p role="alert" className="rounded-md bg-bad-soft px-3 py-2 text-sm text-bad">{state.error}</p>}
      <SubmitButton className="w-full" disabled={disabled}>{publish ? "Anmelden und Auftrag einstellen" : "Anmelden und Entwurf übernehmen"}</SubmitButton>
    </form>
  );
}
