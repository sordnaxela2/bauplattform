import Link from "next/link";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/authz";
import { PageHeader, EmptyState, Badge, LinkButton } from "@/components/ui";
import { formatEUR } from "@/lib/money";

export const metadata = { title: "Handwerkernetzwerk" };

export default async function Network() {
  const u = await requireUser();
  const rows = await db.select({ org: schema.organizations, contracts: sql<number>`count(${schema.contracts.id})`, volume: sql<number>`sum(${schema.contracts.currentNetCents})` })
    .from(schema.contracts).innerJoin(schema.organizations, eq(schema.organizations.id, schema.contracts.contractorOrgId))
    .where(eq(schema.contracts.clientOrgId, u.org.id)).groupBy(schema.organizations.id);
  return (
    <div>
      <PageHeader title="Handwerkernetzwerk" subtitle="Betriebe, mit denen Sie bereits zusammengearbeitet haben" actions={<LinkButton href="/handwerker" variant="secondary">Betriebe finden</LinkButton>} />
      {!rows.length ? <EmptyState title="Noch keine Zusammenarbeit">Nach der ersten Vergabe erscheinen Ihre Auftragnehmer hier. Ausschreibungen mit Sichtbarkeit „Im eigenen Handwerkernetzwerk“ richten sich an diese Betriebe.</EmptyState> : (
        <ul className="grid gap-3 md:grid-cols-2">
          {rows.map(({ org, contracts, volume }) => (
            <li key={org.id} className="rounded-lg border border-border bg-surface p-4">
              <div className="flex items-start justify-between"><Link href={`/unternehmen/${org.slug}`} className="font-semibold text-brand hover:underline">{org.name}</Link>{org.verification === "verified" && <Badge tone="ok">verifiziert</Badge>}</div>
              <p className="text-xs text-ink-3">{org.city}</p>
              <p className="mt-2 text-sm">{contracts} Auftrag/Aufträge · {formatEUR(Number(volume), { compact: true })}</p>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-xs text-ink-3">Bewertungen nach Auftragsabschluss: <Badge>noch nicht verfügbar</Badge></p>
    </div>
  );
}
