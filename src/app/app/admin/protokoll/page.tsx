import { desc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/authz";
import { PageHeader } from "@/components/ui";

export const metadata = { title: "Systemprotokoll" };

export default async function AuditLog() {
  const u = await requireUser();
  if (!u.isPlatformAdmin) notFound();
  const rows = await db.select({ l: schema.auditLogs, user: schema.users.name, org: schema.organizations.name }).from(schema.auditLogs)
    .leftJoin(schema.users, eq(schema.users.id, schema.auditLogs.userId)).leftJoin(schema.organizations, eq(schema.organizations.id, schema.auditLogs.organizationId))
    .orderBy(desc(schema.auditLogs.createdAt)).limit(300);
  return (
    <div>
      <PageHeader title="Systemprotokoll" subtitle="Unveränderliche Protokollierung fachlicher Ereignisse (letzte 300)" breadcrumb={[{ href: "/app/admin", label: "Administration" }]} />
      <div className="overflow-x-auto rounded-lg border border-border bg-surface shadow-card">
        <table className="w-full min-w-[800px] text-sm">
          <thead className="border-b border-border bg-surface text-left text-xs text-ink-3"><tr><th className="px-3 py-2">Zeit</th><th className="px-3 py-2">Aktion</th><th className="px-3 py-2">Objekt</th><th className="px-3 py-2">Nutzer / Organisation</th><th className="px-3 py-2">Daten</th></tr></thead>
          <tbody className="divide-y divide-border">
            {rows.map(({ l, user, org }) => <tr key={l.id}><td className="whitespace-nowrap px-3 py-1.5 text-xs">{l.createdAt.toLocaleString("de-DE")}</td><td className="px-3 py-1.5 font-mono text-xs">{l.action}</td><td className="px-3 py-1.5 text-xs">{l.entity} {l.entityId?.slice(0, 8)}</td><td className="px-3 py-1.5 text-xs">{user ?? "System"} · {org ?? "–"}</td><td className="max-w-[320px] truncate px-3 py-1.5 font-mono text-[11px] text-ink-3">{l.data ? JSON.stringify(l.data) : ""}</td></tr>)}
          </tbody>
        </table>
      </div>
    </div>
  );
}
