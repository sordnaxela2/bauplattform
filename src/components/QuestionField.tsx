"use client";
import { useEffect, useState } from "react";
import { UNKNOWN, type Question } from "@/modules/questionnaire/engine";
import { Badge, Input, Textarea } from "@/components/ui";
import { SourceBadge } from "@/components/status";
import { cn } from "@/lib/utils";

/** Gemeinsame Bausteine für Fragenkataloge (Wizard im Konto und öffentlicher Auftragsassistent). */
export function Choice({ selected, onClick, title, sub }: { selected: boolean; onClick: () => void; title: string; sub?: string }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={selected}
      className={cn("rounded-md border px-4 py-3 text-left shadow-xs transition-colors", selected ? "border-brand bg-brand-soft ring-1 ring-brand" : "border-border bg-surface hover:border-border-strong")}>
      <div className="text-sm font-medium">{title}</div>{sub && <div className="mt-0.5 text-xs text-ink-2">{sub}</div>}
    </button>
  );
}

export function QuestionField({ q, value, source, onChange }: { q: Question; value: unknown; source?: string; onChange: (v: unknown, source?: string) => void }) {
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
