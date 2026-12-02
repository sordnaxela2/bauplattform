"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Printer } from "lucide-react";
import { updateInvoiceDraftAction, submitInvoiceAction } from "@/app/actions/contracts";
import { Alert, Badge, Button, Field, Input, Select } from "@/components/ui";
import { formatEUR, formatQty, lineTotal, parseQuantity } from "@/lib/money";
import { quantityFromPercent } from "@/modules/invoices/calc";
import { cn } from "@/lib/utils";

export function PrintButton() {
  return <Button variant="secondary" onClick={() => window.print()}><Printer className="h-4 w-4" /> Drucken / PDF</Button>;
}

type Line = { id: string; contractItemId: string | null; ordinal: string; shortText: string; unit: string; contractQuantity: string; previousQuantity: string; cumulativeQuantity: string; unitPriceCents: number; cumulativeNetCents: number };

export function InvoiceDraftEditor({ invoice, lines, steps, warnings, checks, hints, aiLabel, hasTaxId }: {
  invoice: { id: string; type: "progress" | "final"; servicePeriodStart: string | null; servicePeriodEnd: string | null };
  lines: Line[]; steps: { label: string; cents: number }[]; warnings: string[]; checks: { level: string; message: string }[]; hints: { severity: string; text: string }[]; aiLabel: string; hasTaxId: boolean;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"qty" | "pct">("qty");
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(lines.filter((l) => l.contractItemId).map((l) => [l.contractItemId!, formatQty(l.cumulativeQuantity)])));
  const [meta, setMeta] = useState({ type: invoice.type, servicePeriodStart: invoice.servicePeriodStart ?? "", servicePeriodEnd: invoice.servicePeriodEnd ?? "" });
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);

  const qtyOf = (l: Line) => {
    const v = vals[l.contractItemId!] ?? "0";
    if (mode === "pct") { const p = Number(v.replace(",", ".")); try { return Number.isFinite(p) ? quantityFromPercent(l.contractQuantity, p) : null; } catch { return null; } }
    return parseQuantity(v || "0");
  };
  const switchMode = (m: "qty" | "pct") => {
    if (m === mode) return;
    const next: Record<string, string> = {};
    for (const l of lines) { if (!l.contractItemId) continue; const q = qtyOf(l) ?? "0"; next[l.contractItemId] = m === "pct" ? (Number(l.contractQuantity) > 0 ? String(Math.round((Number(q) / Number(l.contractQuantity)) * 1000) / 10).replace(".", ",") : "0") : formatQty(q); }
    setVals(next); setMode(m);
  };
  const preview = lines.reduce((a, l) => { const q = l.contractItemId ? qtyOf(l) : l.cumulativeQuantity; return a + (q ? lineTotal(q, l.unitPriceCents) : 0); }, 0);
  const save = async () => {
    setBusy(true); setErr(null);
    const cumulative: Record<string, string> = {};
    for (const l of lines) { if (!l.contractItemId) continue; const q = qtyOf(l); if (q == null) { setBusy(false); setErr(`Ungültiger Wert bei Position ${l.ordinal}.`); return false; } cumulative[l.contractItemId] = q; }
    const r = await updateInvoiceDraftAction(invoice.id, { cumulative, type: meta.type, servicePeriodStart: meta.servicePeriodStart || null, servicePeriodEnd: meta.servicePeriodEnd || null });
    setBusy(false);
    if (!r.ok) { setErr(r.error); return false; }
    setDirty(false); router.refresh();
    return true;
  };
  const submit = async () => {
    if (dirty && !(await save())) return;
    setBusy(true);
    const r = await submitInvoiceAction(invoice.id);
    setBusy(false); setConfirm(false);
    if (!r.ok) setErr(r.error); else router.refresh();
  };
  const fillAll = (pct: number) => { setMode("pct"); setVals(Object.fromEntries(lines.filter((l) => l.contractItemId).map((l) => [l.contractItemId!, String(pct)]))); setDirty(true); };

  return (
    <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
      <div className="space-y-4">
        <div className="grid gap-4 rounded-lg border border-border bg-surface p-4 sm:grid-cols-3">
          <Field label="Rechnungsart"><Select value={meta.type} onChange={(e) => { setMeta({ ...meta, type: e.target.value as "progress" | "final" }); setDirty(true); }}><option value="progress">Abschlagsrechnung</option><option value="final">Schlussrechnung</option></Select></Field>
          <Field label="Leistungszeitraum von" required><Input type="date" value={meta.servicePeriodStart} onChange={(e) => { setMeta({ ...meta, servicePeriodStart: e.target.value }); setDirty(true); }} /></Field>
          <Field label="bis" required><Input type="date" min={meta.servicePeriodStart || undefined} value={meta.servicePeriodEnd} onChange={(e) => { setMeta({ ...meta, servicePeriodEnd: e.target.value }); setDirty(true); }} /></Field>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-ink-2">Erfassung:</span>
          <div className="inline-flex rounded-md border border-border bg-surface p-0.5 text-sm">
            {(["qty", "pct"] as const).map((m) => <button key={m} onClick={() => switchMode(m)} className={cn("rounded px-3 py-1", mode === m ? "bg-brand text-white" : "")}>{m === "qty" ? "Kumulierte Menge" : "Fertigstellung in %"}</button>)}
          </div>
          {meta.type === "final" && <Button size="sm" variant="secondary" onClick={() => fillAll(100)}>Alle Positionen 100 %</Button>}
        </div>
        <div className="overflow-x-auto rounded-lg border border-border bg-surface shadow-card">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="border-b border-border bg-surface text-left text-xs text-ink-3"><tr><th className="px-2 py-2">OZ</th><th className="px-2 py-2">Leistung</th><th className="px-2 py-2 text-right">Vertrag</th><th className="px-2 py-2 text-right">bisher abger.</th><th className="w-36 px-2 py-2 text-right">{mode === "qty" ? "kumuliert (Menge)" : "kumuliert (%)"}</th><th className="px-2 py-2 text-right">kumuliert €</th></tr></thead>
            <tbody className="divide-y divide-border">
              {lines.map((l) => { const q = l.contractItemId ? qtyOf(l) : l.cumulativeQuantity; const over = q != null && Number(q) > Number(l.contractQuantity); const less = q != null && Number(q) < Number(l.previousQuantity); return (
                <tr key={l.id} className={cn(over && "bg-warn-soft", less && "bg-bad-soft")}>
                  <td className="px-2 py-1.5 font-mono text-xs">{l.ordinal}</td><td className="px-2 py-1.5">{l.shortText}</td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{formatQty(l.contractQuantity)} {l.unit}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-ink-2">{formatQty(l.previousQuantity)}</td>
                  <td className="px-2 py-1">{l.contractItemId ? <Input aria-label={`Kumuliert ${l.ordinal}`} inputMode="decimal" className={cn("h-8 text-right", q == null && "border-bad")} value={vals[l.contractItemId] ?? ""} onChange={(e) => { setVals({ ...vals, [l.contractItemId!]: e.target.value }); setDirty(true); }} /> : formatQty(l.cumulativeQuantity)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{q != null ? formatEUR(lineTotal(q, l.unitPriceCents)) : "–"}</td>
                </tr>
              ); })}
            </tbody>
          </table>
        </div>
      </div>
      <aside className="space-y-4">
        <div className="sticky top-4 space-y-4">
          <div className="rounded-lg border border-border bg-surface p-4">
            <h2 className="font-semibold">Berechnung</h2>
            {dirty ? <p className="mt-2 text-sm text-warn">Kumulierte Leistung (Vorschau): <b>{formatEUR(preview)}</b>. Bitte „Neu berechnen“, um Nachlass, Einbehalt, Vorrechnungen und USt. verbindlich zu berechnen.</p> : (
              <table className="mt-2 w-full text-sm"><tbody>{steps.map((s, i) => <tr key={i} className={i === steps.length - 1 ? "border-t-2 border-ink font-semibold" : s.label.startsWith("Nettobetrag") ? "border-t border-border" : ""}><td className="py-0.5 pr-2">{s.label}</td><td className="text-right tabular-nums">{formatEUR(s.cents)}</td></tr>)}</tbody></table>
            )}
            <p className="mt-2 text-xs text-ink-3">Berechnung serverseitig, exakt in Cent; Rundung je Position kaufmännisch.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="secondary" onClick={save} disabled={busy || !dirty}>{busy ? "…" : "Neu berechnen & speichern"}</Button>
              {!confirm ? <Button onClick={() => setConfirm(true)} disabled={busy}>Rechnung einreichen</Button> : null}
            </div>
            {confirm && (
              <div className="mt-3 rounded-md border border-brand bg-brand-soft p-3 text-sm">
                <p>Nach dem Einreichen wird die Rechnung nummeriert und festgeschrieben. Änderungen sind dann nur per Storno möglich.</p>
                <div className="mt-2 flex gap-2"><Button size="sm" onClick={submit} disabled={busy}>Verbindlich einreichen</Button><Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>Abbrechen</Button></div>
              </div>
            )}
            {err && <p className="mt-2 text-sm text-bad">{err}</p>}
            {!hasTaxId && <Alert tone="warn">Für das Einreichen fehlt Ihre Steuernummer oder USt-IdNr. <Link href="/app/profil" className="underline">Im Profil ergänzen</Link></Alert>}
          </div>
          {warnings.length > 0 && <Alert tone="warn" title="Hinweise">{warnings.map((w, i) => <span key={i} className="block">{w}</span>)}</Alert>}
          <div className="rounded-lg border border-border bg-surface p-4 text-sm">
            <h2 className="font-semibold">Prüfung vor dem Einreichen</h2>
            <ul className="mt-2 space-y-1">{checks.map((c, i) => <li key={i} className={c.level === "error" ? "text-bad" : c.level === "warning" ? "text-warn" : "text-ok"}>{c.level === "ok" ? "✓" : "!"} {c.message}</li>)}</ul>
            {hints.length > 0 && <div className="mt-3 border-t border-border pt-2"><p className="text-xs font-medium">Rechnungsassistent <Badge tone="info">{aiLabel}</Badge></p><ul className="mt-1 space-y-1 text-xs text-ink-2">{hints.map((h, i) => <li key={i}>{h.text}</li>)}</ul><p className="mt-1 text-[11px] text-ink-3">Der Assistent gibt nur Hinweise. Beträge werden ausschließlich deterministisch berechnet.</p></div>}
          </div>
        </div>
      </aside>
    </div>
  );
}
