import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/authz";
import { projectControlling } from "@/modules/controlling/service";
import { PageHeader, EmptyState, DemoBadge, Stat } from "@/components/ui";
import { formatEUR } from "@/lib/money";

export const metadata = { title: "Finanzierte Projekte" };

export default async function BankHome() {
  const u = await requireUser();
  if (u.org.kind !== "bank") return <EmptyState title="Nur für Banken und Investoren" />;
  const fs = await db.select({ f: schema.financingFacilities, p: schema.projects, owner: schema.organizations.name }).from(schema.financingFacilities)
    .innerJoin(schema.projects, eq(schema.projects.id, schema.financingFacilities.projectId)).innerJoin(schema.organizations, eq(schema.organizations.id, schema.projects.organizationId))
    .where(and(eq(schema.financingFacilities.bankOrgId, u.org.id), eq(schema.financingFacilities.bankAccessGranted, true)));
  const data = await Promise.all(fs.map(async (x) => ({ ...x, c: await projectControlling(x.p.id) })));
  return (
    <div>
      <PageHeader title="Finanzierte Projekte" subtitle="Nur Projekte, für die der Kreditnehmer Ihnen Lesezugriff freigegeben hat." />
      {!data.length ? <EmptyState title="Keine freigegebenen Projekte" /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {data.map(({ f, p, owner, c }) => (
            <Link key={f.id} href={`/app/bank/${p.id}`} className="rounded-lg border border-border bg-surface p-4 hover:border-border-strong">
              <div className="flex justify-between"><div><h2 className="font-semibold">{p.name}</h2><p className="text-xs text-ink-3">{owner} · {p.city} · {f.name}</p></div>{p.isDemo && <DemoBadge />}</div>
              <div className="mt-3 grid grid-cols-3 gap-2"><Stat label="Darlehen" value={formatEUR(f.loanCents, { compact: true })} /><Stat label="Abgerufen" value={formatEUR(f.drawnCents, { compact: true })} /><Stat label="Kostenprognose" value={formatEUR(c.totals.forecastCents, { compact: true })} tone={c.totals.varianceCents > 0 ? "bad" : "ok"} /></div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
