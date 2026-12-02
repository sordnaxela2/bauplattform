import Link from "next/link";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSession } from "@/lib/session";
import { findInvitationByToken } from "@/modules/tenders/service";
import { claimInvitationAction } from "@/app/actions/tenders";
import { Alert, buttonClass } from "@/components/ui";
import { SubmitButton } from "@/components/forms";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Einladung zur Angebotsabgabe", robots: { index: false } };

export default async function InvitationLanding({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const inv = await findInvitationByToken(token);
  const tender = inv ? await db.query.tenders.findFirst({ where: eq(schema.tenders.id, inv.tenderId) }) : null;
  const client = tender ? await db.query.organizations.findFirst({ where: eq(schema.organizations.id, tender.organizationId) }) : null;
  const s = await getSession();
  const next = `/einladung/${token}`;
  return (
    <div className="mx-auto max-w-xl px-4 py-16">
      {!inv || !tender ? <Alert tone="bad" title="Einladung ungültig">Der Link ist ungültig oder abgelaufen.</Alert> : (
        <div className="rounded-lg border border-border bg-surface p-6">
          <p className="text-sm text-ink-2">{client?.name} lädt Sie ein, ein Angebot abzugeben:</p>
          <h1 className="mt-1 text-xl font-semibold">{tender.title}</h1>
          <p className="mt-1 text-sm text-ink-3">Angebotsfrist: {formatDate(tender.bidDeadline)}</p>
          {tender.status !== "published" && <div className="mt-4"><Alert tone="warn">Die Angebotsphase ist beendet.</Alert></div>}
          <div className="mt-6">
            {!s ? (
              <div className="flex flex-wrap gap-2">
                <Link href={`/registrieren?rolle=handwerker&next=${encodeURIComponent(next)}`} className={buttonClass("primary")}>Kostenlos registrieren</Link>
                <Link href={`/login?next=${encodeURIComponent(next)}`} className={buttonClass("secondary")}>Anmelden</Link>
              </div>
            ) : s.org.kind === "client" || s.org.kind === "bank" ? <Alert tone="warn">Bitte melden Sie sich mit einem Handwerksbetrieb an, um die Einladung anzunehmen.</Alert>
            : inv.contractorOrgId && inv.contractorOrgId !== s.org.id ? <Alert tone="bad">Diese Einladung ist einem anderen Unternehmen zugeordnet.</Alert> : (
              <form action={claimInvitationAction.bind(null, token)}><SubmitButton>Einladung für {s.org.name} annehmen und Unterlagen ansehen</SubmitButton></form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
