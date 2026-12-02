import { BRAND } from "@/lib/brand";
import { headers } from "next/headers";
import { requireUser } from "@/lib/authz";
import { listApiTokens } from "@/modules/apitokens/service";
import { revokeApiTokenAction } from "@/app/actions/account";
import { ActionButton } from "@/components/forms";
import { Badge, NotAvailable, PageHeader, Panel } from "@/components/ui";
import { formatDate } from "@/lib/utils";
import { TokenCreate } from "./TokenCreate";

export const metadata = { title: "KI-Assistenten verbinden" };

/** Eigenen Claude oder ChatGPT mit der Plattform verbinden (MCP-Server). */
export default async function AiAssistants() {
  const user = await requireUser();
  const tokens = await listApiTokens({ userId: user.id, orgId: user.org.id, role: user.role });
  const h = await headers();
  const base = (process.env.PUBLIC_BASE_URL || `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`).replace(/\/$/, "");
  const mcpUrl = `${base}/api/mcp`;
  return (
    <div className="space-y-6">
      <PageHeader title="KI-Assistenten verbinden" subtitle="Nutzen Sie Ihren eigenen Claude oder ChatGPT, um Aufträge zu beschreiben und den Stand Ihrer Ausschreibungen abzufragen." />
      <Panel title="So funktioniert es">
        <ul className="space-y-1.5 text-sm text-ink-2">
          <li>Ihr Assistent spricht über das offene Model Context Protocol (MCP) mit der Plattform. Adresse des Servers: <code className="rounded bg-subtle px-1.5 py-0.5 font-mono text-xs text-ink">{mcpUrl}</code></li>
          <li><b className="text-ink">Ohne Schlüssel</b> kann jeder Assistent Leistungen suchen, Fragenkataloge lesen und einen Auftragsentwurf anlegen. Der Nutzer erhält einen Link, prüft alles und schickt selbst ab.</li>
          <li><b className="text-ink">Mit Ihrem persönlichen Schlüssel</b> landen Entwürfe direkt in Ihrem Konto, und der Assistent kann Ihre Ausschreibungen und eingegangenen Angebote lesen.</li>
          <li>Assistenten können <b className="text-ink">nichts veröffentlichen, vergeben, freigeben oder bezahlen</b>. Alle übernommenen Werte sind als KI-Vorschlag markiert.</li>
        </ul>
      </Panel>
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Claude">
          <ol className="list-decimal space-y-1.5 pl-4 text-sm text-ink-2">
            <li><b className="text-ink">Claude.ai / Claude Desktop:</b> Einstellungen → Konnektoren → „Eigenen Konnektor hinzufügen“, URL <code className="font-mono text-xs">{mcpUrl}</code> eintragen. Das verbindet ohne Schlüssel (Entwurf mit Link).</li>
            <li><b className="text-ink">Claude Code:</b> Schlüssel unten erstellen und den angezeigten Befehl <code className="font-mono text-xs">claude mcp add …</code> ausführen.</li>
            <li>Dann z. B. fragen: „Erstelle bei {BRAND.name} einen Auftrag: zwei Trennwände im Dachgeschoss, 9 m, 2,5 m hoch, PLZ 50667.“</li>
          </ol>
        </Panel>
        <Panel title="ChatGPT">
          <ol className="list-decimal space-y-1.5 pl-4 text-sm text-ink-2">
            <li>Einstellungen → Apps & Konnektoren → Entwicklermodus aktivieren → „Konnektor erstellen“, URL <code className="font-mono text-xs">{mcpUrl}</code>, Authentifizierung „Keine“.</li>
            <li>Im Chat den Konnektor auswählen und den Auftrag beschreiben. ChatGPT gibt Ihnen den Link zum Prüfen und Abschicken.</li>
            <li>Anmeldung mit Ihrem Konto per OAuth direkt in ChatGPT/Claude.ai: <NotAvailable /></li>
          </ol>
        </Panel>
      </div>
      <Panel title="Persönliche Schlüssel">
        <TokenCreate mcpUrl={mcpUrl} />
        <ul className="mt-5 divide-y divide-border text-sm">
          {tokens.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <span><b>{t.name}</b> <span className="font-mono text-xs text-ink-3">{t.prefix}…</span>
                <span className="block text-xs text-ink-3">Erstellt {formatDate(t.createdAt)} · {t.lastUsedAt ? `zuletzt genutzt ${formatDate(t.lastUsedAt)}` : "noch nicht genutzt"}</span></span>
              {t.revokedAt ? <Badge>widerrufen</Badge> : <ActionButton variant="ghost" size="sm" action={revokeApiTokenAction.bind(null, t.id)} confirm={`Schlüssel „${t.name}“ widerrufen? Verbundene Assistenten verlieren sofort den Zugriff.`}>Widerrufen</ActionButton>}
            </li>
          ))}
          {!tokens.length && <li className="py-3 text-ink-3">Noch keine Schlüssel.</li>}
        </ul>
        <p className="mt-3 text-xs text-ink-3">Ein Schlüssel hat die Rechte Ihrer Rolle in „{user.org.name}“. Jeder Zugriff wird protokolliert.</p>
      </Panel>
    </div>
  );
}
