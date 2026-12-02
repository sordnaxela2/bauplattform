"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, KeyRound } from "lucide-react";
import { createApiTokenAction } from "@/app/actions/account";
import { Alert, Button, Field, Input } from "@/components/ui";

export function TokenCreate({ mcpUrl }: { mcpUrl: string }) {
  const [name, setName] = useState("Claude Desktop");
  const [token, setToken] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  if (token) {
    const cmd = `claude mcp add --transport http bauplattform ${mcpUrl} --header "Authorization: Bearer ${token}"`;
    return (
      <Alert tone="ok" title="Schlüssel erstellt – jetzt kopieren">
        <p>Der Schlüssel wird nur dieses eine Mal angezeigt. Bewahren Sie ihn wie ein Passwort auf.</p>
        <code className="mt-2 block break-all rounded bg-surface px-2 py-1.5 font-mono text-xs text-ink" data-testid="api-token">{token}</code>
        <p className="mt-3 text-xs">Befehl für Claude Code:</p>
        <code className="mt-1 block break-all rounded bg-surface px-2 py-1.5 font-mono text-xs text-ink">{cmd}</code>
        <div className="mt-3 flex gap-2">
          <Button size="sm" variant="secondary" onClick={async () => { await navigator.clipboard?.writeText(token); setCopied(true); }}><Copy className="h-4 w-4" /> {copied ? "Kopiert" : "Schlüssel kopieren"}</Button>
          <Button size="sm" variant="ghost" onClick={() => { setToken(null); router.refresh(); }}>Fertig</Button>
        </div>
      </Alert>
    );
  }
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
      <div className="flex-1"><Field label="Name des Schlüssels" hint="z. B. „Claude Desktop“ oder „ChatGPT“"><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} /></Field></div>
      <Button disabled={pending} onClick={() => start(async () => { setErr(null); const r = await createApiTokenAction(name); if (r.ok) setToken(String(r.data)); else setErr(r.error); })}><KeyRound className="h-4 w-4" /> Schlüssel erstellen</Button>
      {err && <p role="alert" className="text-sm text-bad">{err}</p>}
    </div>
  );
}
