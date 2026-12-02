import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/authz";
import { can } from "@/lib/permissions";
import { projectControlling } from "@/modules/controlling/service";
import { PageHeader, EmptyState, DemoBadge, Input, Select, Panel, Progress } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/forms";
import { createProjectAction } from "@/app/actions/projects";
import { formatEUR } from "@/lib/money";
import { PROJECT_KINDS, PROPERTY_TYPES, label } from "@/lib/labels";

export const metadata = { title: "Projekte" };

export default async function Projects() {
  const u = await requireUser();
  const ps = await db.select().from(schema.projects).where(eq(schema.projects.organizationId, u.org.id)).orderBy(desc(schema.projects.createdAt));
  const data = await Promise.all(ps.map(async (p) => ({ p, c: await projectControlling(p.id) })));
  return (
    <div className="space-y-6">
      <PageHeader title="Projekte & Controlling" subtitle={`${ps.length} Projekte`} />
      {!ps.length ? <EmptyState title="Noch keine Projekte">Projekte entstehen beim Erstellen eines Auftrags oder hier direkt.</EmptyState> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {data.map(({ p, c }) => { const budget = c.totals.currentCents || p.budgetCents || 0; const used = budget ? Math.round((c.totals.approvedNetCents / budget) * 100) : 0; return (
            <Link key={p.id} href={`/app/projekte/${p.id}`} className="rounded-lg border border-border bg-surface p-4 hover:border-border-strong">
              <div className="flex items-start justify-between gap-2"><div><h2 className="font-semibold">{p.name}</h2><p className="text-xs text-ink-3">{label(PROJECT_KINDS, p.projectKind)} · {label(PROPERTY_TYPES, p.propertyType)} · {p.postalCode} {p.city}</p></div>{p.isDemo && <DemoBadge />}</div>
              <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
                <div><dt className="text-xs text-ink-3">Budget</dt><dd className="tabular-nums">{formatEUR(budget, { compact: true })}</dd></div>
                <div><dt className="text-xs text-ink-3">Prognose</dt><dd className={`tabular-nums ${c.totals.forecastCents > budget ? "text-bad" : ""}`}>{formatEUR(c.totals.forecastCents, { compact: true })}</dd></div>
                <div><dt className="text-xs text-ink-3">Vergeben</dt><dd className="tabular-nums">{formatEUR(c.totals.awardedCents + c.totals.approvedChangeCents, { compact: true })}</dd></div>
              </dl>
              <div className="mt-3"><div className="mb-1 flex justify-between text-xs text-ink-3"><span>Geprüft abgerechnet</span><span>{used} %</span></div><Progress value={used} /></div>
            </Link>
          ); })}
        </div>
      )}
      {can(u.role, "project.manage") && (
        <Panel title="Neues Projekt anlegen">
          <ActionForm action={createProjectAction} redirectTo={(id) => `/app/projekte/${id}`} className="grid gap-3 md:grid-cols-4">
            <label className="text-sm md:col-span-2">Projektname<Input name="name" required /></label>
            <label className="text-sm">Art<Select name="projectKind">{PROJECT_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></label>
            <label className="text-sm">Immobilie<Select name="propertyType">{PROPERTY_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></label>
            <label className="text-sm md:col-span-2">Straße<Input name="street" /></label>
            <label className="text-sm">PLZ<Input name="postalCode" required pattern="\d{5}" inputMode="numeric" /></label>
            <label className="text-sm">Ort<Input name="city" required /></label>
            <label className="text-sm">Gesamtbudget netto (€)<Input name="budget" inputMode="decimal" /></label>
            <label className="text-sm">Baubeginn<Input name="startDate" type="date" /></label>
            <label className="text-sm">Fertigstellung<Input name="endDate" type="date" /></label>
            <div className="flex items-end"><SubmitButton>Projekt anlegen</SubmitButton></div>
          </ActionForm>
        </Panel>
      )}
    </div>
  );
}
