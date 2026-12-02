import { desc } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/authz";
import { PageHeader, Alert, Badge } from "@/components/ui";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "E-Mail-Postausgang" };

export default async function Outbox() {
  const u = await requireUser();
  if (!u.isPlatformAdmin) notFound();
  const rows = await db.select().from(schema.emailOutbox).orderBy(desc(schema.emailOutbox.createdAt)).limit(200);
  return (
    <div className="space-y-4">
      <PageHeader title="E-Mail-Postausgang" breadcrumb={[{ href: "/app/admin", label: "Administration" }]} />
      <Alert tone="warn">In dieser Umgebung ist kein E-Mail-Versand angebunden. Alle E-Mails werden nur hier protokolliert (Status „nicht versendet“).</Alert>
      <ul className="space-y-3">
        {rows.map((m) => (
          <li key={m.id} className="rounded-lg border border-border bg-surface p-4 text-sm">
            <div className="flex flex-wrap justify-between gap-2"><b>{m.subject}</b><span className="text-xs text-ink-3">{formatDate(m.createdAt)} <Badge>{m.status === "not_sent_demo" ? "nicht versendet" : m.status}</Badge></span></div>
            <p className="text-xs text-ink-3">An: {m.toEmail}</p>
            <pre className="mt-2 whitespace-pre-wrap font-sans text-xs text-ink-2">{m.body}</pre>
          </li>
        ))}
        {!rows.length && <li className="text-sm text-ink-3">Leer.</li>}
      </ul>
    </div>
  );
}
