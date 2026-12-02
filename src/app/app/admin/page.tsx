import Link from "next/link";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requireUser } from "@/lib/authz";
import { notFound } from "next/navigation";
import { PageHeader, Stat } from "@/components/ui";

export const metadata = { title: "Administration" };

export default async function Admin() {
  const u = await requireUser();
  if (!u.isPlatformAdmin) notFound();
  const q = async (t: string) => Number((await db.execute<{ n: string }>(sql.raw(`select count(*)::text as n from ${t}`)))[0].n);
  const [orgs, users, tenders, bids, contracts, invoices, outbox] = await Promise.all(["organizations", "users", "tenders", "bids", "contracts", "invoices", "email_outbox"].map(q));
  return (
    <div className="space-y-6">
      <PageHeader title="Administration" />
      <div className="grid grid-cols-2 gap-4 rounded-lg border border-border bg-surface p-4 md:grid-cols-7">
        <Stat label="Organisationen" value={orgs} /><Stat label="Nutzer" value={users} /><Stat label="Ausschreibungen" value={tenders} /><Stat label="Angebote" value={bids} /><Stat label="Aufträge" value={contracts} /><Stat label="Rechnungen" value={invoices} /><Stat label="E-Mails (nicht versendet)" value={outbox} />
      </div>
      <ul className="space-y-2 text-sm"><li><Link className="text-brand hover:underline" href="/app/admin/gewerke">Gewerke & Fragenkataloge</Link></li><li><Link className="text-brand hover:underline" href="/app/admin/postausgang">E-Mail-Postausgang</Link></li><li><Link className="text-brand hover:underline" href="/app/admin/protokoll">Systemprotokoll</Link></li></ul>
    </div>
  );
}
