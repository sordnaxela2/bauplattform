"use client";
import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { saveBidAction, submitBidAction, withdrawBidAction } from "@/app/actions/tenders";
import { Alert, Badge, Button, Field, Input, Textarea } from "@/components/ui";
import { SourceBadge } from "@/components/status";
import { centsToInput, formatEUR, formatQty, lineTotal, parseEuroToCents, percentOf } from "@/lib/money";
import { cn } from "@/lib/utils";

type Item = { id: string; sectionId: string | null; ordinal: string; shortText: string; longText: string | null; quantity: string; unit: string; itemType: string; quantitySource: string };
type Bid = { id: string; status: string; version: number; discountBp: number; cashDiscountBp: number; cashDiscountDays: number | null; validUntil: string | null; executionStart: string | null; executionEnd: string | null; notes: string | null; deviations: string | null };

export function BidEditor({ bid, editable, boqId, sections, items, prices }: { bid: Bid; editable: boolean; boqId: string | null; sections: { id: string; ordinal: string; title: string }[]; items: Item[]; prices: Record<string, number | null> }) {
  const router = useRouter();
  const [p, setP] = useState<Record<string, string>>(() => Object.fromEntries(items.map((i) => [i.id, prices[i.id] != null ? centsToInput(prices[i.id]) : ""])));
  const dirtyPrices = useRef<Set<string>>(new Set());
  const [f, setF] = useState({ discountPct: bid.discountBp ? String(bid.discountBp / 100).replace(".", ",") : "", cashDiscountPct: bid.cashDiscountBp ? String(bid.cashDiscountBp / 100).replace(".", ",") : "", cashDiscountDays: bid.cashDiscountDays ? String(bid.cashDiscountDays) : "", validUntil: bid.validUntil ?? "", executionStart: bid.executionStart ?? "", executionEnd: bid.executionEnd ?? "", notes: bid.notes ?? "", deviations: bid.deviations ?? "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [onlyOpen, setOnlyOpen] = useState(false);

  const calc = useMemo(() => {
    let gross = 0, missing = 0; const bad: string[] = [];
    for (const i of items) {
      const v = p[i.id]?.trim();
      if (!v) { if (i.itemType === "normal") missing++; continue; }
      const c = parseEuroToCents(v);
      if (c == null) { bad.push(i.ordinal); continue; }
      if (i.itemType === "normal") gross += lineTotal(i.quantity, c);
    }
    const dBp = Math.round(Number((f.discountPct || "0").replace(",", ".")) * 100) || 0;
    const disc = percentOf(gross, dBp);
    return { gross, disc, net: gross - disc, missing, bad };
  }, [p, f.discountPct, items]);

  const save = async (quiet = false) => {
    setBusy(true); setMsg(null);
    const changed = Object.fromEntries([...dirtyPrices.current].map((id) => [id, p[id] ?? ""]));
    const r = await saveBidAction(bid.id, { prices: changed, ...f });
    setBusy(false);
    if (!r.ok) { setMsg({ ok: false, text: r.error }); return false; }
    dirtyPrices.current.clear();
    if (!quiet) setMsg({ ok: true, text: "Zwischengespeichert." });
    router.refresh();
    return true;
  };
  const submit = async () => {
    if (!(await save(true))) return;
    setBusy(true);
    const r = await submitBidAction(bid.id);
    setBusy(false); setConfirm(false);
    setMsg(r.ok ? { ok: true, text: "Angebot verbindlich abgegeben." } : { ok: false, text: r.error });
    router.refresh();
  };
  const shown = onlyOpen ? items.filter((i) => !p[i.id]?.trim()) : items;
  const sec = new Map(sections.map((s) => [s.id, s]));
  let lastSec: string | null | undefined;

  return (
    <div className="space-y-4">
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-4 rounded-lg border border-border bg-surface p-3 shadow-sm">
        <span className="text-sm">Netto: <b className="tabular-nums">{formatEUR(calc.net)}</b>{calc.disc > 0 && <span className="text-xs text-ink-3"> (vor Nachlass {formatEUR(calc.gross)})</span>}</span>
        <span className="text-sm text-ink-2">USt. und Rechnungsbeträge werden erst bei Rechnungsstellung berechnet.</span>
        {calc.missing > 0 && <Badge tone="warn">{calc.missing} Position(en) ohne Preis</Badge>}
        {calc.bad.length > 0 && <Badge tone="bad">Ungültige Preise: {calc.bad.slice(0, 5).join(", ")}</Badge>}
        <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={onlyOpen} onChange={(e) => setOnlyOpen(e.target.checked)} /> nur offene Positionen</label>
        {boqId && <a href={`/api/lv/${boqId}/export`} className="text-sm text-brand hover:underline">LV als Excel</a>}
        {editable && <span className="ml-auto flex gap-2"><Button variant="secondary" size="sm" onClick={() => save()} disabled={busy}>Zwischenspeichern</Button></span>}
      </div>
      {msg && <Alert tone={msg.ok ? "ok" : "bad"}>{msg.text}</Alert>}
      <div className="overflow-x-auto rounded-lg border border-border bg-surface shadow-card">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="border-b border-border bg-surface text-left text-xs text-ink-3"><tr><th className="px-2 py-2">OZ</th><th className="px-2 py-2">Leistung</th><th className="px-2 py-2 text-right">Menge</th><th className="px-2 py-2">Einheit</th><th className="w-36 px-2 py-2 text-right">Einheitspreis (€)</th><th className="w-32 px-2 py-2 text-right">Gesamt</th></tr></thead>
          <tbody>
            {shown.map((i) => {
              const head = i.sectionId !== lastSec ? sec.get(i.sectionId ?? "") : undefined; lastSec = i.sectionId;
              const c = p[i.id]?.trim() ? parseEuroToCents(p[i.id]) : null;
              return [
                head && <tr key={`s-${head.id}`} className="border-t border-border bg-bg"><td className="px-2 py-2 font-mono text-xs">{head.ordinal}</td><td colSpan={5} className="px-2 py-2 font-semibold">{head.title}</td></tr>,
                <tr key={i.id} className={cn("border-t border-border align-top", !p[i.id]?.trim() && i.itemType === "normal" && "bg-warn-soft/40")}>
                  <td className="px-2 py-2 font-mono text-xs">{i.ordinal}</td>
                  <td className="px-2 py-2">{i.shortText}{i.itemType !== "normal" && <Badge className="ml-1">{i.itemType === "contingency" ? "Bedarfsposition" : "Alternativ"}</Badge>}
                    {i.longText && <details><summary className="cursor-pointer text-xs text-ink-3">Langtext</summary><p className="whitespace-pre-line text-xs text-ink-2">{i.longText}</p></details>}
                    {i.quantitySource !== "confirmed" && <span className="mt-1 block"><SourceBadge source={i.quantitySource} /> <span className="text-xs text-ink-3">Menge vom Auftraggeber nicht bestätigt</span></span>}</td>
                  <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">{formatQty(i.quantity)}</td><td className="px-2 py-2">{i.unit}</td>
                  <td className="px-2 py-1">{editable ? <Input inputMode="decimal" aria-label={`Einheitspreis ${i.ordinal}`} value={p[i.id] ?? ""} className={cn("h-8 text-right", p[i.id]?.trim() && c == null && "border-bad")}
                    onChange={(e) => { dirtyPrices.current.add(i.id); setP((x) => ({ ...x, [i.id]: e.target.value })); }} /> : <span className="block text-right tabular-nums">{c != null ? formatEUR(c) : "–"}</span>}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{c != null ? formatEUR(lineTotal(i.quantity, c)) : "–"}</td>
                </tr>,
              ];
            })}
          </tbody>
        </table>
      </div>
      <div className="grid gap-4 rounded-lg border border-border bg-surface p-4 md:grid-cols-3">
        <Field label="Nachlass auf Angebotssumme (%)"><Input disabled={!editable} inputMode="decimal" value={f.discountPct} onChange={(e) => setF({ ...f, discountPct: e.target.value })} /></Field>
        <Field label="Skonto (%)"><Input disabled={!editable} inputMode="decimal" value={f.cashDiscountPct} onChange={(e) => setF({ ...f, cashDiscountPct: e.target.value })} /></Field>
        <Field label="Skontofrist (Tage)"><Input disabled={!editable} inputMode="numeric" value={f.cashDiscountDays} onChange={(e) => setF({ ...f, cashDiscountDays: e.target.value.replace(/\D/g, "") })} /></Field>
        <Field label="Bindefrist bis"><Input disabled={!editable} type="date" value={f.validUntil} onChange={(e) => setF({ ...f, validUntil: e.target.value })} /></Field>
        <Field label="Ausführung ab"><Input disabled={!editable} type="date" value={f.executionStart} onChange={(e) => setF({ ...f, executionStart: e.target.value })} /></Field>
        <Field label="Ausführung bis"><Input disabled={!editable} type="date" value={f.executionEnd} onChange={(e) => setF({ ...f, executionEnd: e.target.value })} /></Field>
        <Field label="Anmerkungen zum Angebot" className="md:col-span-3"><Textarea disabled={!editable} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
        <Field label="Abweichungen / Vorbehalte" hint="Werden dem Auftraggeber im Preisspiegel deutlich angezeigt." className="md:col-span-3"><Textarea disabled={!editable} value={f.deviations} onChange={(e) => setF({ ...f, deviations: e.target.value })} /></Field>
      </div>
      {editable && (
        <div className="flex flex-wrap items-center gap-2">
          {!confirm ? <Button size="lg" onClick={() => setConfirm(true)} disabled={busy || calc.bad.length > 0}>{bid.status === "submitted" ? "Geändertes Angebot erneut abgeben" : "Angebot verbindlich abgeben"}</Button> : (
            <div className="w-full rounded-lg border border-brand bg-brand-soft p-4 text-sm">
              <p><b>Angebot über {formatEUR(calc.net)} netto verbindlich abgeben?</b>{calc.missing > 0 && <> {calc.missing} Position(en) sind nicht bepreist und werden als „nicht angeboten“ gewertet.</>}</p>
              <div className="mt-3 flex gap-2"><Button onClick={submit} disabled={busy}>{busy ? "Wird abgegeben …" : "Verbindlich abgeben"}</Button><Button variant="ghost" onClick={() => setConfirm(false)}>Abbrechen</Button></div>
            </div>
          )}
          {bid.status === "submitted" && !confirm && <Button variant="danger" onClick={async () => { const r = await withdrawBidAction(bid.id); setMsg(r.ok ? { ok: true, text: "Angebot zurückgezogen." } : { ok: false, text: r.error }); router.refresh(); }}>Angebot zurückziehen</Button>}
        </div>
      )}
    </div>
  );
}
