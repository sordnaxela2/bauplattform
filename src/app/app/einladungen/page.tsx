import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/authz";
import { PageHeader, LinkButton } from "@/components/ui";
import { StatusBadge } from "@/components/status";
import { ActionButton } from "@/components/forms";
import { TenderTable } from "@/components/TenderTable";
import { respondInvitationAction } from "@/app/actions/tenders";

export const metadata = { title: "Einladungen" };

export default async function Invitations() {
  const u = await requireUser();
  const rows = await db.select({ i: schema.tenderInvitations, t: schema.tenders, trade: schema.trades.name, city: schema.projects.city, plz: schema.projects.postalCode, client: schema.organizations.name })
    .from(schema.tenderInvitations).innerJoin(schema.tenders, eq(schema.tenders.id, schema.tenderInvitations.tenderId)).innerJoin(schema.trades, eq(schema.trades.id, schema.tenders.tradeId))
    .innerJoin(schema.projects, eq(schema.projects.id, schema.tenders.projectId)).innerJoin(schema.organizations, eq(schema.organizations.id, schema.tenders.organizationId))
    .where(eq(schema.tenderInvitations.contractorOrgId, u.org.id)).orderBy(desc(schema.tenderInvitations.createdAt));
  return (
    <div>
      <PageHeader title="Einladungen" subtitle="Auftraggeber, die Sie direkt zur Angebotsabgabe eingeladen haben" />
      <TenderTable empty="Keine Einladungen vorhanden."
        rows={rows.map(({ i, t, trade, city, plz, client }) => ({ id: t.id, title: t.title, trade, city, postalCode: plz, deadline: t.bidDeadline, volumeCents: t.estimatedVolumeCents, showBudget: t.showBudget, isDemo: t.isDemo,
          extra: <p className="mt-1 flex items-center gap-2 text-xs">von {client} <StatusBadge status={i.status} /></p>,
          action: t.status !== "published" ? <StatusBadge status={t.status} /> : i.status === "declined" ? null : (
            <span className="flex flex-wrap justify-end gap-1"><LinkButton size="sm" href={`/app/angebote/${t.id}`}>{i.status === "bid_submitted" ? "Angebot ansehen" : "Angebot erstellen"}</LinkButton>
              {(i.status === "pending" || i.status === "viewed") && <ActionButton action={respondInvitationAction.bind(null, i.id, false, "Keine Kapazität")} confirm="Einladung ablehnen (Grund: keine Kapazität)?">Ablehnen</ActionButton>}</span>
          ) }))} />
    </div>
  );
}
