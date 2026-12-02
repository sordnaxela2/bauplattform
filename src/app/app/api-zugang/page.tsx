import { requireUser } from "@/lib/authz";
import { can } from "@/lib/permissions";
import { Alert, Badge, Input, PageHeader, Panel } from "@/components/ui";
import { ActionButton, ActionForm, SubmitButton } from "@/components/forms";
import { createApiKeyAction, revokeApiKeyAction } from "@/app/actions/api";
import { API_SCOPES, listApiKeys } from "@/modules/api/keys";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "API & Integrationen" };

export default async function ApiAccess() {
  const u = await requireUser();
  const allowed = can(u.role, "api.manage");
  const keys = await listApiKeys(u.org.id);
  const status = (k: (typeof keys)[number]) => k.revokedAt ? <Badge tone="bad">widerrufen</Badge> : k.expiresAt && k.expiresAt < new Date() ? <Badge tone="warn">abgelaufen</Badge> : <Badge tone="ok">aktiv</Badge>;
  return (
    <div className="space-y-6">
      <PageHeader title="API & Integrationen" subtitle="Daten aus der Plattform automatisch in ERP, AVA, Controlling oder Buchhaltung übernehmen" />
      {!allowed && <Alert tone="info">API-Schlüssel können nur Inhaber und Administratoren verwalten.</Alert>}
      <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
        <Panel title="So funktioniert die API">
          <div className="space-y-3 text-sm">
            <p>Die API ist lesend. Ein Schlüssel gehört Ihrer Organisation und sieht nur deren Daten: Projekte, Ausschreibungen, eingegangene Angebote und Rechnungen inklusive XRechnung.</p>
            <p className="font-medium">Beispiel: alle Angebote einer Woche abrufen</p>
            <pre className="overflow-x-auto rounded-md bg-subtle p-3 text-xs">{`curl -H "Authorization: Bearer bpk_…" \\
  "https://<ihre-plattform>/api/v1/bids?submitted_from=2026-11-23&submitted_to=2026-11-29"`}</pre>
            <p>Antworten sind JSON, Beträge in Cent, seitenweise mit <code>next_cursor</code>. Höchstens 120 Anfragen pro Minute je Schlüssel.</p>
            <p><a className="text-brand hover:underline" href="/api/v1/openapi.json" target="_blank" rel="noreferrer">OpenAPI-Beschreibung (JSON)</a> für Postman, Power BI oder eigene Entwicklung.</p>
            <ul className="space-y-1 text-xs text-ink-2">
              <li><Badge>noch nicht verfügbar</Badge> Webhooks (Benachrichtigung Ihres Systems bei neuem Angebot oder freigegebener Rechnung)</li>
              <li><Badge>noch nicht verfügbar</Badge> Schreibender Zugriff (z. B. LV importieren, Freigaben)</li>
            </ul>
          </div>
        </Panel>
        <Panel title="Neuen Schlüssel anlegen">
          <ActionForm action={createApiKeyAction} resetOnSuccess className="space-y-3">
            <fieldset disabled={!allowed} className="space-y-3">
              <label className="block text-sm">Name<Input name="name" placeholder="z. B. ERP-Anbindung" required maxLength={80} /></label>
              <div className="space-y-1 text-sm">
                <span className="block">Berechtigungen</span>
                {Object.entries(API_SCOPES).map(([k, label]) => <label key={k} className="flex items-center gap-2"><input type="checkbox" name="scopes" value={k} defaultChecked={k !== "read:projects"} /> {label} <code className="text-xs text-ink-3">{k}</code></label>)}
              </div>
              <label className="block text-sm">Läuft ab am (optional)<Input name="expiresAt" type="date" /></label>
              <SubmitButton>Schlüssel erstellen</SubmitButton>
            </fieldset>
          </ActionForm>
          <p className="mt-2 text-xs text-ink-3">Der Schlüssel wird nur einmal angezeigt und nur als Prüfsumme gespeichert. Behandeln Sie ihn wie ein Passwort.</p>
        </Panel>
      </div>
      <Panel title="Schlüssel">
        {!keys.length ? <p className="text-sm text-ink-3">Noch keine Schlüssel.</p> : (
          <ul className="divide-y divide-border text-sm">
            {keys.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span><b>{k.name}</b> <code className="text-xs text-ink-3">{k.keyPrefix}…</code> {status(k)}
                  <span className="block text-xs text-ink-3">{(k.scopes as string[]).join(", ")} · erstellt {formatDate(k.createdAt)} · zuletzt genutzt {k.lastUsedAt ? formatDate(k.lastUsedAt) : "nie"}{k.expiresAt ? ` · läuft ab ${formatDate(k.expiresAt)}` : ""}</span></span>
                {allowed && !k.revokedAt && <ActionButton action={revokeApiKeyAction.bind(null, k.id)} variant="danger" confirm="Schlüssel sofort sperren?">Widerrufen</ActionButton>}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
