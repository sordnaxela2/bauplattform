"use client";
import { Fragment, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, Copy, Download, GripVertical, Plus, Trash2, Upload } from "lucide-react";
import * as A from "@/app/actions/boq";
import { Alert, Badge, Button, Input, Select, Textarea } from "@/components/ui";
import { SourceBadge, SOURCE_LABEL } from "@/components/status";
import { formatEUR, formatQty, lineTotal, centsToInput } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { ActionResult } from "@/app/actions/_util";

type Item = { id: string; sectionId: string | null; ordinal: string; shortText: string; longText: string | null; quantity: string; unit: string; estUnitPriceCents: number | null; itemType: string; quantitySource: string; materialRequirements: string | null; comment: string | null };
type Section = { id: string; ordinal: string; title: string };
const TYPE_LABEL: Record<string, string> = { normal: "Normal", alternative: "Alternativ", contingency: "Bedarf" };

export function BoqEditor({ boqId, editable, readOnlyReason, sections, items, estimateCents }: { boqId: string; editable: boolean; readOnlyReason: string | null; sections: Section[]; items: Item[]; estimateCents: number | null }) {
  const router = useRouter();
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<{ id: string; field: string } | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [drag, setDrag] = useState<string[] | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [newSection, setNewSection] = useState("");

  const run = async (p: Promise<ActionResult<unknown>>, clearSel = false) => {
    setBusy(true); setErr(null);
    const r = await p;
    setBusy(false);
    if (!r.ok) { setErr(r.error); return false; }
    if (clearSel) setSel(new Set());
    router.refresh();
    return true;
  };
  const s = q.trim().toLowerCase();
  const filtered = useMemo(() => (s ? items.filter((i) => i.shortText.toLowerCase().includes(s) || i.ordinal.includes(s) || (i.longText ?? "").toLowerCase().includes(s)) : items), [items, s]);
  const groups = useMemo(() => {
    const g = sections.map((sec) => ({ sec, items: filtered.filter((i) => i.sectionId === sec.id) }));
    const orphan = filtered.filter((i) => !i.sectionId || !sections.some((x) => x.id === i.sectionId));
    if (orphan.length) g.push({ sec: { id: "", ordinal: "99", title: "Ohne Titel" }, items: orphan });
    return g;
  }, [sections, filtered]);
  const toggle = (id: string) => { const n = new Set(sel); if (n.has(id)) n.delete(id); else n.add(id); setSel(n); };
  const allVisibleSelected = filtered.length > 0 && filtered.every((i) => sel.has(i.id));
  const selIds = [...sel];
  const sectionSum = (its: Item[]) => its.filter((i) => i.itemType === "normal" && i.estUnitPriceCents != null).reduce((a, i) => a + lineTotal(i.quantity, i.estUnitPriceCents!), 0);

  const save = async (it: Item, field: string, value: string) => {
    setEdit(null);
    const cur = field === "estUnitPriceCents" ? centsToInput(it.estUnitPriceCents) : field === "quantity" ? formatQty(it.quantity) : String((it as Record<string, unknown>)[field] ?? "");
    if (value === cur) return;
    await run(A.updateBoqItemAction(boqId, it.id, field, value));
  };
  const cell = (it: Item, field: "shortText" | "quantity" | "unit" | "estUnitPriceCents", display: React.ReactNode, cls = "") => {
    const isEdit = edit?.id === it.id && edit.field === field;
    if (!editable) return <td className={cn("px-2 py-1.5", cls)}>{display}</td>;
    return (
      <td className={cn("px-1 py-0.5", cls)} onClick={() => !isEdit && setEdit({ id: it.id, field })}>
        {isEdit ? (
          <input autoFocus aria-label={field} className="h-8 w-full rounded border border-brand bg-surface px-1.5 text-sm outline-none"
            defaultValue={field === "estUnitPriceCents" ? centsToInput(it.estUnitPriceCents) : field === "quantity" ? formatQty(it.quantity) : it[field]}
            inputMode={field === "quantity" || field === "estUnitPriceCents" ? "decimal" : undefined}
            onBlur={(e) => save(it, field, e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setEdit(null); }} />
        ) : <div className="min-h-8 cursor-text rounded px-1 py-1 hover:bg-subtle">{display}</div>}
      </td>
    );
  };
  const onDrop = async (beforeItemId: string | null, sectionId: string | null) => {
    if (!drag) return;
    const ids = drag; setDrag(null);
    if (beforeItemId && ids.includes(beforeItemId)) return;
    await run(A.moveBoqItemsAction(boqId, ids, beforeItemId, sectionId), true);
  };

  return (
    <div className="space-y-3">
      {!editable && readOnlyReason && <Alert tone="info">{readOnlyReason}</Alert>}
      <div className="no-print sticky top-0 z-10 -mx-1 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface p-2 shadow-sm">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Positionen durchsuchen …" className="w-56" aria-label="Positionen durchsuchen" />
        {editable && (<>
          <span className="text-xs text-ink-3">{sel.size ? `${sel.size} ausgewählt` : "Mehrfachauswahl über Kontrollkästchen"}</span>
          <Button size="sm" variant="secondary" disabled={!sel.size || busy} onClick={() => run(A.duplicateBoqItemsAction(boqId, selIds), true)}><Copy className="h-3.5 w-3.5" /> Duplizieren</Button>
          <Select aria-label="In Titel verschieben" className="h-8 w-48 text-xs" disabled={!sel.size || busy} value="" onChange={(e) => e.target.value && run(A.moveBoqItemsAction(boqId, selIds, null, e.target.value), true)}>
            <option value="">In Titel verschieben …</option>{sections.map((x) => <option key={x.id} value={x.id}>{x.ordinal} {x.title}</option>)}
          </Select>
          <DeleteButton disabled={!sel.size || busy} count={sel.size} onConfirm={() => run(A.deleteBoqItemsAction(boqId, selIds), true)} />
          <span className="mx-1 h-6 w-px bg-border" />
          <Button size="sm" variant="secondary" onClick={() => setShowImport((v) => !v)}><Upload className="h-3.5 w-3.5" /> Excel einfügen</Button>
        </>)}
        <a href={`/api/lv/${boqId}/export`} className="inline-flex h-8 items-center gap-1 rounded-md border border-border px-2.5 text-sm hover:bg-subtle"><Download className="h-3.5 w-3.5" /> Excel-Export</a>
        <span className="ml-auto text-sm text-ink-2">Kostenschätzung: <b>{estimateCents != null ? formatEUR(estimateCents) : "unvollständig"}</b></span>
      </div>
      {err && <Alert tone="bad">{err}</Alert>}
      {showImport && editable && <ImportPanel boqId={boqId} onDone={() => { setShowImport(false); router.refresh(); }} />}

      <div className="overflow-x-auto rounded-lg border border-border bg-surface shadow-card">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="border-b border-border bg-surface text-left text-xs text-ink-3">
            <tr>
              {editable && <th className="w-8 px-2 py-2"><input type="checkbox" aria-label="Alle auswählen" checked={allVisibleSelected} onChange={() => setSel(allVisibleSelected ? new Set() : new Set(filtered.map((i) => i.id)))} /></th>}
              {editable && <th className="w-5" />}
              <th className="w-20 px-2 py-2">OZ</th><th className="px-2 py-2">Kurztext</th><th className="w-28 px-2 py-2 text-right">Menge</th><th className="w-20 px-2 py-2">Einheit</th>
              <th className="w-28 px-2 py-2 text-right">EP (Schätzung)</th><th className="w-28 px-2 py-2 text-right">GP</th><th className="w-24 px-2 py-2">Typ</th><th className="w-28 px-2 py-2">Menge ist</th>
            </tr>
          </thead>
          <tbody>
            {groups.map(({ sec, items: its }) => (
              <Fragment key={sec.id || "orphan"}>
                <tr className="border-t border-border bg-bg" onDragOver={(e) => drag && e.preventDefault()} onDrop={() => onDrop(null, sec.id || null)}>
                  <td colSpan={editable ? 10 : 8} className="px-2 py-2">
                    <div className="flex items-center gap-2">
                      <button aria-label="Titel ein-/ausklappen" onClick={() => { const n = new Set(collapsed); if (n.has(sec.id)) n.delete(sec.id); else n.add(sec.id); setCollapsed(n); }}>{collapsed.has(sec.id) ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}</button>
                      <span className="font-mono text-xs text-ink-3">{sec.ordinal}</span>
                      {editable && sec.id ? <SectionTitle title={sec.title} onSave={(t) => run(A.renameBoqSectionAction(boqId, sec.id, t))} /> : <b>{sec.title}</b>}
                      <span className="text-xs text-ink-3">{its.length} Pos.</span>
                      <span className="ml-auto text-xs tabular-nums text-ink-2">{formatEUR(sectionSum(its))}</span>
                      {editable && sec.id && <>
                        <button className="text-xs text-brand hover:underline" onClick={() => run(A.addBoqItemAction(boqId, null, sec.id))}>+ Position</button>
                        <DeleteButton small count={its.length} label="Titel" onConfirm={() => run(A.deleteBoqSectionAction(boqId, sec.id))} />
                      </>}
                    </div>
                  </td>
                </tr>
                {!collapsed.has(sec.id) && its.map((it) => (
                  <Fragment key={it.id}>
                    <tr className={cn("border-t border-border align-top", sel.has(it.id) && "bg-brand-soft/50", Number(it.quantity) <= 0 && "bg-warn-soft/60", drag?.includes(it.id) && "opacity-40")}
                      draggable={editable} onDragStart={() => setDrag(sel.has(it.id) ? selIds : [it.id])} onDragEnd={() => setDrag(null)}
                      onDragOver={(e) => drag && e.preventDefault()} onDrop={(e) => { e.stopPropagation(); onDrop(it.id, null); }}>
                      {editable && <td className="px-2 py-2"><input type="checkbox" aria-label={`Position ${it.ordinal} auswählen`} checked={sel.has(it.id)} onChange={() => toggle(it.id)} /></td>}
                      {editable && <td className="cursor-grab py-2 text-ink-3" title="Ziehen zum Verschieben"><GripVertical className="h-4 w-4" /></td>}
                      <td className="px-2 py-1.5"><button className="flex items-center gap-1 font-mono text-xs" onClick={() => { const n = new Set(open); if (n.has(it.id)) n.delete(it.id); else n.add(it.id); setOpen(n); }} aria-label="Details">{open.has(it.id) ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}{it.ordinal}</button></td>
                      {cell(it, "shortText", <span>{it.shortText}{it.longText && !open.has(it.id) && <span className="block truncate text-xs text-ink-3">{it.longText}</span>}</span>)}
                      {cell(it, "quantity", <span className="block text-right tabular-nums">{formatQty(it.quantity)}</span>, "text-right")}
                      {cell(it, "unit", it.unit)}
                      {cell(it, "estUnitPriceCents", <span className="block text-right tabular-nums">{it.estUnitPriceCents != null ? formatEUR(it.estUnitPriceCents) : "–"}</span>, "text-right")}
                      <td className="px-2 py-1.5 text-right tabular-nums text-ink-2">{it.estUnitPriceCents != null ? formatEUR(lineTotal(it.quantity, it.estUnitPriceCents)) : "–"}</td>
                      <td className="px-2 py-1.5">{editable ? <select aria-label="Positionstyp" className="rounded border border-border bg-surface text-xs" value={it.itemType} onChange={(e) => run(A.updateBoqItemAction(boqId, it.id, "itemType", e.target.value))}>{Object.entries(TYPE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select> : TYPE_LABEL[it.itemType]}</td>
                      <td className="px-2 py-1.5">{editable ? <select aria-label="Herkunft der Menge" className="rounded border border-border bg-surface text-xs" value={it.quantitySource} onChange={(e) => run(A.updateBoqItemAction(boqId, it.id, "quantitySource", e.target.value))}>{Object.entries(SOURCE_LABEL).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select> : <SourceBadge source={it.quantitySource} />}</td>
                    </tr>
                    {open.has(it.id) && (
                      <tr className="bg-bg"><td colSpan={editable ? 10 : 8} className="px-4 py-3">
                        <div className="grid gap-3 md:grid-cols-3">
                          <DetailField label="Langtext" value={it.longText} editable={editable} rows={4} onSave={(v) => run(A.updateBoqItemAction(boqId, it.id, "longText", v))} className="md:col-span-3" />
                          <DetailField label="Materialvorgaben" value={it.materialRequirements} editable={editable} onSave={(v) => run(A.updateBoqItemAction(boqId, it.id, "materialRequirements", v))} />
                          <DetailField label="Kommentar (intern)" value={it.comment} editable={editable} onSave={(v) => run(A.updateBoqItemAction(boqId, it.id, "comment", v))} />
                          {editable && <div className="flex items-end gap-2"><Button size="sm" variant="secondary" onClick={() => run(A.addBoqItemAction(boqId, it.id, null))}><Plus className="h-3.5 w-3.5" /> Position darunter</Button></div>}
                        </div>
                      </td></tr>
                    )}
                  </Fragment>
                ))}
              </Fragment>
            ))}
            {!items.length && <tr><td colSpan={10} className="px-4 py-6 text-center text-sm text-ink-3">Noch keine Positionen. Legen Sie einen Titel an oder fügen Sie ein LV aus Excel ein.</td></tr>}
          </tbody>
        </table>
      </div>
      {editable && (
        <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (await run(A.addBoqSectionAction(boqId, newSection))) setNewSection(""); }}>
          <Input value={newSection} onChange={(e) => setNewSection(e.target.value)} placeholder="Neuer Titel, z. B. Abhangdecken" className="max-w-sm" aria-label="Neuer Titel" />
          <Button type="submit" variant="secondary" disabled={!newSection.trim() || busy}><Plus className="h-4 w-4" /> Titel anlegen</Button>
        </form>
      )}
      <p className="text-xs text-ink-3">Mengen und Preise werden exakt (Dezimal, Cent) gerechnet. GAEB-Import/-Export (DA XML) ist <b>noch nicht verfügbar</b>; Excel-Einfügen und Excel-Export funktionieren.</p>
    </div>
  );
}

function SectionTitle({ title, onSave }: { title: string; onSave: (t: string) => void }) {
  const [e, setE] = useState(false);
  if (!e) return <button className="font-semibold hover:underline" onClick={() => setE(true)}>{title}</button>;
  return <input autoFocus aria-label="Titel" defaultValue={title} className="h-7 rounded border border-brand px-1.5 text-sm font-semibold" onBlur={(ev) => { setE(false); if (ev.target.value.trim() && ev.target.value !== title) onSave(ev.target.value); }} onKeyDown={(ev) => { if (ev.key === "Enter") (ev.target as HTMLInputElement).blur(); }} />;
}

function DetailField({ label, value, editable, onSave, rows = 2, className }: { label: string; value: string | null; editable: boolean; onSave: (v: string) => void; rows?: number; className?: string }) {
  return (
    <label className={cn("block text-xs", className)}><span className="mb-1 block font-medium text-ink-2">{label}</span>
      {editable ? <Textarea rows={rows} defaultValue={value ?? ""} onBlur={(e) => e.target.value !== (value ?? "") && onSave(e.target.value)} className="min-h-0 text-sm" /> : <p className="whitespace-pre-line text-sm">{value || "–"}</p>}
    </label>
  );
}

function DeleteButton({ onConfirm, disabled, count, small, label = "Positionen" }: { onConfirm: () => void; disabled?: boolean; count: number; small?: boolean; label?: string }) {
  const [ask, setAsk] = useState(false);
  if (ask) return <span className="inline-flex items-center gap-1 rounded border border-bad/40 bg-bad-soft px-2 py-0.5 text-xs text-bad">{label === "Titel" ? `Titel mit ${count} Pos. löschen?` : `${count} löschen?`}<button className="font-semibold underline" onClick={() => { setAsk(false); onConfirm(); }}>Ja</button><button onClick={() => setAsk(false)}>Nein</button></span>;
  if (small) return <button aria-label={`${label} löschen`} className="text-ink-3 hover:text-bad" onClick={() => setAsk(true)}><Trash2 className="h-3.5 w-3.5" /></button>;
  return <Button size="sm" variant="secondary" disabled={disabled} onClick={() => setAsk(true)}><Trash2 className="h-3.5 w-3.5" /> Löschen</Button>;
}

function ImportPanel({ boqId, onDone }: { boqId: string; onDone: () => void }) {
  const [text, setText] = useState("");
  const [prev, setPrev] = useState<{ items: number; sections: number; errors: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <h2 className="font-semibold">LV aus Excel einfügen</h2>
      <p className="mt-1 text-xs text-ink-2">Markieren Sie in Excel die Spalten inklusive Kopfzeile (z. B. OZ, Kurztext, Menge, Einheit, EP) und fügen Sie sie hier ein. Zeilen ohne Menge und Einheit werden als Titel übernommen. CSV mit Semikolon funktioniert ebenfalls.</p>
      <Textarea rows={8} value={text} onChange={(e) => { setText(e.target.value); setPrev(null); }} className="mt-3 font-mono text-xs" placeholder={"OZ\tKurztext\tMenge\tEinheit\tEP\n01\tTrennwände\t\t\t\n01.001\tMetallständerwand CW 75, 2-lagig beplankt\t120\tm2\t52,00"} />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button variant="secondary" disabled={!text.trim() || busy} onClick={async () => { setBusy(true); setErr(null); const r = await A.previewImportAction(text); setBusy(false); if (r.ok) setPrev(r.data!); else setErr(r.error); }}>Vorschau</Button>
        {prev && <Button disabled={!prev.items || busy} onClick={async () => { setBusy(true); const r = await A.importBoqAction(boqId, text); setBusy(false); if (r.ok) onDone(); else setErr(r.error); }}>{prev.items} Positionen in {prev.sections} Titeln übernehmen</Button>}
        {prev && <Badge tone="info">Mengenherkunft: „aus Dokument“</Badge>}
      </div>
      {prev?.errors.map((e, i) => <p key={i} className="mt-1 text-xs text-warn">{e}</p>)}
      {err && <p className="mt-2 text-sm text-bad">{err}</p>}
    </div>
  );
}
