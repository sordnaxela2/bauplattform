import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/authz";
import { PageHeader } from "@/components/ui";
import { ActionButton } from "@/components/forms";
import { TenderTable } from "@/components/TenderTable";
import { toggleBookmarkAction } from "@/app/actions/marketplace";

export const metadata = { title: "Merkliste" };

export default async function Bookmarks() {
  const u = await requireUser();
  const rows = await db.select({ t: schema.tenders, trade: schema.trades.name, city: schema.projects.city, plz: schema.projects.postalCode })
    .from(schema.tenderBookmarks).innerJoin(schema.tenders, eq(schema.tenders.id, schema.tenderBookmarks.tenderId)).innerJoin(schema.trades, eq(schema.trades.id, schema.tenders.tradeId)).innerJoin(schema.projects, eq(schema.projects.id, schema.tenders.projectId))
    .where(eq(schema.tenderBookmarks.userId, u.id));
  return (
    <div>
      <PageHeader title="Merkliste" subtitle="Gemerkte Ausschreibungen (persönlich)" />
      <TenderTable empty="Noch nichts gemerkt. Im Marktplatz können Sie Ausschreibungen mit „Merken“ speichern."
        rows={rows.map(({ t, trade, city, plz }) => ({ id: t.id, title: t.title, trade, city, postalCode: plz, deadline: t.bidDeadline, volumeCents: t.estimatedVolumeCents, showBudget: t.showBudget, isDemo: t.isDemo,
          action: <ActionButton action={toggleBookmarkAction.bind(null, t.id)}>Entfernen</ActionButton> }))} />
    </div>
  );
}
