import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/authz";
import { can } from "@/lib/permissions";
import { Alert, Badge, Input, PageHeader, Panel, Select, Textarea } from "@/components/ui";
import { ActionButton, ActionForm, SubmitButton } from "@/components/forms";
import { updateProfileAction, addCertificationAction, deleteCertificationAction } from "@/app/actions/account";
import { formatDate } from "@/lib/utils";
import { centsToInput } from "@/lib/money";
import { ORG_KIND, CERT_KINDS } from "@/lib/labels";

export const metadata = { title: "Unternehmensprofil" };
const ROLE: Record<string, string> = { owner: "Inhaber", admin: "Administrator", project_manager: "Projektleitung", site_manager: "Bauleitung", architect: "Architekt", commercial: "Kaufmännisch", accountant: "Buchhaltung", member: "Mitarbeiter", viewer: "Lesezugriff" };

export default async function Profile({ searchParams }: { searchParams: Promise<{ willkommen?: string }> }) {
  const u = await requireUser();
  const sp = await searchParams;
  const org = (await db.query.organizations.findFirst({ where: eq(schema.organizations.id, u.org.id) }))!;
  const contractor = org.kind === "contractor" || org.kind === "both";
  const trades = contractor ? await db.select({ id: schema.trades.id, name: schema.trades.name, parentId: schema.trades.parentId }).from(schema.trades).where(eq(schema.trades.active, true)).orderBy(asc(schema.trades.sortOrder)) : [];
  const mine = new Set((await db.select().from(schema.organizationTrades).where(eq(schema.organizationTrades.organizationId, org.id))).map((t) => t.tradeId));
  const members = await db.select({ m: schema.organizationMembers, name: schema.users.name, email: schema.users.email }).from(schema.organizationMembers).innerJoin(schema.users, eq(schema.users.id, schema.organizationMembers.userId)).where(eq(schema.organizationMembers.organizationId, org.id));
  const edit = can(u.role, "org.manage");
  const certs = contractor ? await db.select().from(schema.certifications).where(eq(schema.certifications.organizationId, org.id)).orderBy(asc(schema.certifications.kind)) : [];
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="space-y-6">
      <PageHeader title="Unternehmensprofil" subtitle={`${ORG_KIND[org.kind]} · Verifizierung: ${org.verification === "verified" ? "geprüft" : "ungeprüft"}`} badges={org.verification === "verified" ? <Badge tone="ok">verifiziert</Badge> : undefined} />
      {sp.willkommen && <Alert tone="info" title="Willkommen!">Hinterlegen Sie Gewerke, Standort und Einsatzradius, damit Ihnen passende Aufträge angezeigt werden.</Alert>}
      {!edit && <Alert tone="info">Nur Inhaber und Administratoren können das Profil ändern.</Alert>}
      <ActionForm action={updateProfileAction} className="space-y-6">
        <fieldset disabled={!edit} className="space-y-6">
          <Panel title="Stammdaten">
            <div className="grid gap-3 md:grid-cols-4">
              <label className="text-sm md:col-span-2">Firmenname<Input name="name" defaultValue={org.name} required /></label>
              <label className="text-sm md:col-span-2">Website<Input name="website" defaultValue={org.website ?? ""} /></label>
              <label className="text-sm md:col-span-2">Straße<Input name="street" defaultValue={org.street ?? ""} /></label>
              <label className="text-sm">PLZ<Input name="postalCode" defaultValue={org.postalCode ?? ""} inputMode="numeric" /></label>
              <label className="text-sm">Ort<Input name="city" defaultValue={org.city ?? ""} /></label>
              <label className="text-sm md:col-span-4">Beschreibung<Textarea name="description" defaultValue={org.description ?? ""} /></label>
            </div>
          </Panel>
          <Panel title="Rechnungs- und Steuerdaten">
            <div className="grid gap-3 md:grid-cols-4">
              <label className="text-sm">USt-IdNr.<Input name="vatId" defaultValue={org.vatId ?? ""} placeholder="DE123456789" /></label>
              <label className="text-sm">Steuernummer<Input name="taxNumber" defaultValue={org.taxNumber ?? ""} /></label>
              <label className="text-sm">IBAN<Input name="iban" defaultValue={org.iban ?? ""} /></label>
              <label className="text-sm">BIC<Input name="bic" defaultValue={org.bic ?? ""} /></label>
              <label className="text-sm md:col-span-2">Rechnungs-E-Mail<Input name="email" type="email" defaultValue={org.email ?? ""} placeholder="rechnung@firma.de" /></label>
              <label className="text-sm md:col-span-2">Telefon<Input name="phone" defaultValue={org.phone ?? ""} /></label>
            </div>
            <p className="mt-2 text-xs text-ink-3">Steuernummer oder USt-IdNr. ist Pflichtangabe auf Rechnungen (§ 14 UStG). Für E-Rechnungen (XRechnung) zusätzlich Pflicht: E-Mail, Telefon und IBAN.</p>
          </Panel>
          {contractor && (<>
            <Panel title="Einsatzgebiet und Kapazität">
              <div className="grid gap-3 md:grid-cols-5">
                <label className="text-sm">Einsatzradius (km)<Input name="radius" inputMode="numeric" defaultValue={org.serviceRadiusKm ?? ""} /></label>
                <label className="text-sm">Mitarbeitende<Input name="employees" inputMode="numeric" defaultValue={org.employeeCount ?? ""} /></label>
                <label className="text-sm">Mindestauftrag (€)<Input name="minOrder" inputMode="decimal" defaultValue={centsToInput(org.minOrderCents)} /></label>
                <label className="text-sm">Max. Auftragsgröße (€)<Input name="maxOrder" inputMode="decimal" defaultValue={centsToInput(org.maxOrderCents)} /></label>
                <label className="text-sm">Verfügbar ab<Input name="availableFrom" type="date" defaultValue={org.availableFrom ?? ""} /></label>
                <label className="text-sm md:col-span-5">Kapazitätshinweis<Input name="capacity" defaultValue={org.capacityNote ?? ""} /></label>
              </div>
            </Panel>
            <Panel title="Gewerke">
              <input type="hidden" name="tradesSubmitted" value="1" />
              <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2 lg:grid-cols-4">
                {trades.filter((t) => !t.parentId).map((t) => (
                  <div key={t.id} className="py-1">
                    <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" name="trade" value={t.id} defaultChecked={mine.has(t.id)} /> {t.name}</label>
                    {trades.filter((c) => c.parentId === t.id).map((c) => <label key={c.id} className="ml-5 flex items-center gap-2 text-xs text-ink-2"><input type="checkbox" name="trade" value={c.id} defaultChecked={mine.has(c.id)} /> {c.name}</label>)}
                  </div>
                ))}
              </div>
            </Panel>
          </>)}
          {edit && <SubmitButton>Profil speichern</SubmitButton>}
        </fieldset>
      </ActionForm>
      {contractor && (
        <Panel title="Steuerliche Nachweise für Auftraggeber">
          <p className="mb-3 text-sm text-ink-2">Auftraggeber, die Unternehmer sind, müssen ohne gültige Freistellungsbescheinigung 15 % Bauabzugsteuer einbehalten (§ 48 EStG). Hinterlegen Sie Ihre Nachweise, damit sie bei der Rechnungsprüfung berücksichtigt werden. Auftraggeber prüfen die Echtheit selbst beim Bundeszentralamt für Steuern.</p>
          {certs.length > 0 && (
            <ul className="mb-3 divide-y divide-border text-sm">{certs.map((c) => {
              const expired = !!c.validUntil && c.validUntil < today;
              return <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span><b className="font-medium">{c.kind}</b>{c.title !== c.kind && <span className="text-ink-3"> · {c.title}</span>}<span className={`block text-xs ${expired ? "text-bad" : "text-ink-3"}`}>gültig bis {formatDate(c.validUntil)}{expired && " – abgelaufen"}</span></span>{edit && <ActionButton variant="ghost" confirm="Nachweis entfernen?" action={deleteCertificationAction.bind(null, c.id)}>entfernen</ActionButton>}</li>;
            })}</ul>
          )}
          {edit && (
            <ActionForm action={addCertificationAction} resetOnSuccess className="grid gap-2 md:grid-cols-4">
              <label className="text-xs md:col-span-2">Art<Select name="kind">{CERT_KINDS.map((k) => <option key={k}>{k}</option>)}</Select></label>
              <label className="text-xs">Gültig bis<Input type="date" name="validUntil" required /></label>
              <label className="text-xs">Sicherheits-/Aktenzeichen<Input name="title" placeholder="optional" /></label>
              <div><SubmitButton size="sm">Nachweis hinzufügen</SubmitButton></div>
            </ActionForm>
          )}
        </Panel>
      )}
      <Panel title="Mitglieder">
        <ul className="divide-y divide-border text-sm">{members.map(({ m, name, email }) => <li key={m.userId} className="flex justify-between py-2"><span>{name} <span className="text-ink-3">{email}</span></span><Badge>{ROLE[m.role] ?? m.role}</Badge></li>)}</ul>
        <p className="mt-2 text-xs text-ink-3">Weitere Mitglieder einladen und Rollen ändern: <Badge>noch nicht verfügbar</Badge>. Zertifikate und Referenzen pflegen: <Badge>noch nicht verfügbar</Badge> (Anzeige im öffentlichen Profil aus Demodaten).</p>
      </Panel>
    </div>
  );
}
