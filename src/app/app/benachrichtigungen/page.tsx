import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/authz";
import { PageHeader, EmptyState } from "@/components/ui";
import { ActionButton } from "@/components/forms";
import { markAllReadAction } from "@/app/actions/account";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Benachrichtigungen" };

export default async function Notifications() {
  const u = await requireUser();
  const rows = await db.select().from(schema.notifications).where(eq(schema.notifications.organizationId, u.org.id)).orderBy(desc(schema.notifications.createdAt)).limit(200);
  return (
    <div>
      <PageHeader title="Benachrichtigungen" subtitle="Ereignisse in Ihrem Unternehmen. E-Mail-Benachrichtigungen werden in dieser Umgebung nicht versendet." actions={rows.some((r) => !r.readAt) && <ActionButton action={markAllReadAction} size="md">Alle als gelesen markieren</ActionButton>} />
      {!rows.length ? <EmptyState title="Keine Benachrichtigungen" /> : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
          {rows.map((n) => (
            <li key={n.id} className="flex items-center gap-3 px-4 py-3 text-sm">
              <span className={`h-2 w-2 shrink-0 rounded-full ${n.readAt ? "bg-transparent" : "bg-brand"}`} aria-label={n.readAt ? undefined : "ungelesen"} />
              {n.link ? <Link href={n.link} className={`flex-1 hover:underline ${n.readAt ? "" : "font-medium"}`}>{n.title}</Link> : <span className="flex-1">{n.title}</span>}
              <span className="text-xs text-ink-3">{formatDate(n.createdAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
