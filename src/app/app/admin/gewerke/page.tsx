import Link from "next/link";
import { asc, eq, sql } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/authz";
import { PageHeader, Panel, Badge, Input, Textarea } from "@/components/ui";
import { ActionButton, ActionForm, SubmitButton } from "@/components/forms";
import { toggleTradeAction, updateQuestionAction } from "@/app/actions/admin";

export const metadata = { title: "Gewerke & Fragen" };

export default async function AdminTrades({ searchParams }: { searchParams: Promise<{ gewerk?: string }> }) {
  const u = await requireUser();
  if (!u.isPlatformAdmin) notFound();
  const sp = await searchParams;
  const trades = await db.select({ t: schema.trades, q: sql<number>`(select count(*) from question_templates q where q.trade_id = ${schema.trades.id})`, r: sql<number>`(select count(*) from boq_generation_rules r where r.trade_id = ${schema.trades.id})` }).from(schema.trades).orderBy(asc(schema.trades.sortOrder));
  const sel = sp.gewerk ? trades.find((x) => x.t.key === sp.gewerk)?.t : null;
  const questions = sel ? await db.select().from(schema.questionTemplates).where(eq(schema.questionTemplates.tradeId, sel.id)).orderBy(asc(schema.questionTemplates.sortOrder)) : [];
  const rules = sel ? await db.select().from(schema.boqGenerationRules).where(eq(schema.boqGenerationRules.tradeId, sel.id)).orderBy(asc(schema.boqGenerationRules.sortOrder)) : [];
  return (
    <div className="space-y-6">
      <PageHeader title="Gewerke & Fragenkataloge" subtitle="Fragen, Bedingungen und LV-Regeln liegen in der Datenbank und werden hier gepflegt." breadcrumb={[{ href: "/app/admin", label: "Administration" }]} />
      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <Panel title={`Gewerke (${trades.length})`} padded={false}>
          <ul className="max-h-[70vh] divide-y divide-border overflow-auto text-sm">
            {trades.map(({ t, q, r }) => (
              <li key={t.id} className={`flex items-center justify-between gap-2 px-3 py-1.5 ${t.parentId ? "pl-7" : ""} ${sel?.id === t.id ? "bg-brand-soft" : ""}`}>
                <Link href={`?gewerk=${t.key}`} className={t.active ? "hover:underline" : "text-ink-3 line-through"}>{t.name}</Link>
                <span className="flex items-center gap-1">{Number(q) > 0 && <Badge tone="ok">{q} F · {r} R</Badge>}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <div className="space-y-4">
          {!sel ? <p className="text-sm text-ink-3">Gewerk links auswählen.</p> : (<>
            <div className="flex items-center justify-between"><h2 className="text-lg font-semibold">{sel.name} <span className="font-mono text-xs text-ink-3">{sel.key}</span></h2>
              <ActionButton action={toggleTradeAction.bind(null, sel.id, !sel.active)} confirm={sel.active ? "Gewerk deaktivieren? Es wird nicht mehr zur Auswahl angeboten." : undefined}>{sel.active ? "Deaktivieren" : "Aktivieren"}</ActionButton></div>
            {!questions.length && <p className="text-sm text-ink-2">Kein eigener Fragenkatalog – es wird der Katalog des übergeordneten Gewerks bzw. der allgemeine Katalog verwendet.</p>}
            {questions.map((q) => (
              <details key={q.id} className="rounded-lg border border-border bg-surface">
                <summary className="cursor-pointer px-4 py-2 text-sm"><span className="font-mono text-xs text-ink-3">{q.key}</span> {q.label} <Badge>{q.type}</Badge>{!q.active && <Badge tone="bad">inaktiv</Badge>}</summary>
                <ActionForm action={updateQuestionAction.bind(null, q.id)} className="grid gap-2 border-t border-border p-4">
                  <label className="text-xs">Fragetext<Input name="label" defaultValue={q.label} /></label>
                  <label className="text-xs">Hilfetext<Textarea name="help" rows={2} defaultValue={q.help ?? ""} /></label>
                  <div className="flex flex-wrap gap-4 text-xs"><label className="flex items-center gap-1"><input type="checkbox" name="required" defaultChecked={q.required} /> Pflicht</label><label className="flex items-center gap-1"><input type="checkbox" name="allowUnknown" defaultChecked={q.allowUnknown} /> „Noch nicht bekannt“ erlauben</label><label className="flex items-center gap-1"><input type="checkbox" name="active" defaultChecked={q.active} /> aktiv</label></div>
                  <div><SubmitButton size="sm">Speichern</SubmitButton></div>
                </ActionForm>
              </details>
            ))}
            {rules.length > 0 && (
              <Panel title={`LV-Generierungsregeln (${rules.length})`} padded={false}>
                <table className="w-full text-xs"><thead className="border-b border-border bg-surface text-left text-ink-3"><tr><th className="px-3 py-1.5">Titel</th><th className="px-3 py-1.5">Kurztext</th><th className="px-3 py-1.5">Menge (Formel)</th><th className="px-3 py-1.5">Einheit</th></tr></thead>
                  <tbody className="divide-y divide-border">{rules.map((r) => <tr key={r.id}><td className="px-3 py-1.5">{r.sectionTitle}</td><td className="px-3 py-1.5">{r.shortText}</td><td className="px-3 py-1.5 font-mono">{r.quantityExpr}</td><td className="px-3 py-1.5">{r.unit}</td></tr>)}</tbody></table>
                <p className="border-t border-border px-3 py-2 text-xs text-ink-3">Regeln und Bedingungen bearbeiten sowie neue Fragen anlegen: <Badge>noch nicht verfügbar</Badge> (Pflege derzeit über src/db/catalog.ts und Seed).</p>
              </Panel>
            )}
          </>)}
        </div>
      </div>
    </div>
  );
}
