import Link from "next/link";
import { and, desc, eq } from "drizzle-orm";
import { ClipboardList, ListChecks, Sparkles } from "lucide-react";
import { db, schema } from "@/db";
import { requireUser, requirePermission } from "@/lib/authz";
import { startDraftAction } from "@/app/actions/wizard";
import { PageHeader, Panel, Badge, Textarea, Alert } from "@/components/ui";
import { SubmitButton } from "@/components/forms";
import { formatDate } from "@/lib/utils";
import { AI_PROVIDER_LABEL } from "@/modules/ai/provider";

export const metadata = { title: "Auftrag erstellen" };

export default async function NewOrder({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  requirePermission(user, "tender.manage");
  const sp = await searchParams;
  const trade = sp.gewerk ? await db.query.trades.findFirst({ where: eq(schema.trades.key, sp.gewerk) }) : null;
  const drafts = await db.select().from(schema.tenderDrafts)
    .where(and(eq(schema.tenderDrafts.organizationId, user.org.id), eq(schema.tenderDrafts.status, "in_progress"))).orderBy(desc(schema.tenderDrafts.updatedAt)).limit(8);
  const projects = await db.select({ id: schema.projects.id, name: schema.projects.name }).from(schema.projects).where(eq(schema.projects.organizationId, user.org.id)).orderBy(desc(schema.projects.createdAt));
  const hidden = (mode: string) => (<>
    <input type="hidden" name="mode" value={mode} />
    {trade && <input type="hidden" name="gewerk" value={trade.key} />}
    {sp.projekt && <input type="hidden" name="projectId" value={sp.projekt} />}
  </>);
  const modes = [
    { mode: "guided", icon: ListChecks, title: "Geführt", text: "Schritt für Schritt mit verständlichen Fragen. Das Leistungsverzeichnis wird aus Ihren Antworten erstellt.", who: "Für private und gelegentliche Auftraggeber" },
    { mode: "professional", icon: ClipboardList, title: "Professionell", text: "Direkt mit Projektdaten, Gewerken und LV arbeiten. LV per Excel-Einfügen importieren, Positionen frei bearbeiten.", who: "Für Bauträger, Architekten, Projektsteuerer" },
  ];
  return (
    <div className="space-y-6">
      {sp.hinweis && <Alert tone="warn">{sp.hinweis}</Alert>}
      <PageHeader title="Auftrag erstellen" subtitle={trade ? <>Gewählte Leistung: <b>{trade.name}</b></> : "Wählen Sie, wie Sie Ihre Ausschreibung erstellen möchten. Sie können jederzeit speichern und später weitermachen."} />
      <div className="grid gap-4 md:grid-cols-3">
        {modes.map((m) => (
          <form key={m.mode} action={startDraftAction} className="flex flex-col rounded-lg border border-border bg-surface p-5">
            {hidden(m.mode)}
            <m.icon className="h-6 w-6 text-brand" />
            <h2 className="mt-3 text-base font-semibold">{m.title}</h2>
            <p className="mt-1 flex-1 text-sm text-ink-2">{m.text}</p>
            <p className="mt-3 text-xs text-ink-3">{m.who}</p>
            <SubmitButton className="mt-4">{m.title} starten</SubmitButton>
          </form>
        ))}
        <form action={startDraftAction} className="flex flex-col rounded-lg border border-border bg-surface p-5">
          {hidden("ai")}
          <Sparkles className="h-6 w-6 text-brand" />
          <h2 className="mt-3 text-base font-semibold">Mit Beschreibung starten</h2>
          <p className="mt-1 text-sm text-ink-2">Beschreiben Sie Ihr Vorhaben. Sie erhalten einen Vorschlag für Gewerke, den Sie prüfen und bestätigen.</p>
          <Textarea name="text" defaultValue={sp.text ?? ""} className="mt-3" placeholder="z. B. Büroetage 400 m², neue Trennwände in Trockenbau, Akustikdecken, Bodenbelag erneuern" required minLength={10} />
          <p className="mt-2"><Badge tone="info">{AI_PROVIDER_LABEL()}</Badge></p>
          <SubmitButton className="mt-3">Beschreibung auswerten</SubmitButton>
        </form>
      </div>
      {projects.length > 0 && !sp.projekt && (
        <Panel title="Für ein bestehendes Projekt ausschreiben">
          <form action={startDraftAction} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="mode" value="professional" />
            <label className="min-w-64 flex-1 text-sm"><span className="mb-1 block text-ink-2">Projekt</span>
              <select name="projectId" className="h-9 w-full rounded-md border border-border-strong bg-surface px-3 text-sm">{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            </label>
            <SubmitButton variant="secondary">Weiteres Gewerk ausschreiben</SubmitButton>
          </form>
        </Panel>
      )}
      {drafts.length > 0 && (
        <Panel title="Gespeicherte Entwürfe" padded={false}>
          <ul className="divide-y divide-border">
            {drafts.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                <Link href={`/app/neu/${d.id}`} className="font-medium text-brand hover:underline">{d.title ?? "Unbenannter Entwurf"}</Link>
                <span className="text-ink-3">zuletzt bearbeitet {formatDate(d.updatedAt)}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}
