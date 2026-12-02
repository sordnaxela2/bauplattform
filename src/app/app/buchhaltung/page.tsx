import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/authz";
import { can } from "@/lib/permissions";
import { Alert, Badge, Input, PageHeader, Panel, Select, buttonClass } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/forms";
import { saveAccountingSettingsAction } from "@/app/actions/accounting";
import { getAccountingSettings, listExportRuns } from "@/modules/exports/service";
import { formatEUR } from "@/lib/money";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Buchhaltung & Exporte" };

function previousMonth() {
  const d = new Date();
  const from = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1));
  const to = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 0));
  return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) };
}

export default async function Accounting({ searchParams }: { searchParams: Promise<{ fehler?: string }> }) {
  const u = await requireUser();
  const sp = await searchParams;
  const allowed = can(u.role, "accounting.export");
  const st = await getAccountingSettings(u.org.id);
  const client = u.org.kind === "client" || u.org.kind === "both";
  const projects = client ? await db.select({ id: schema.projects.id, name: schema.projects.name }).from(schema.projects).where(eq(schema.projects.organizationId, u.org.id)).orderBy(asc(schema.projects.name)) : [];
  const runs = await listExportRuns(u.org.id);
  const cc = (st.projectCostCenters ?? {}) as Record<string, string>;
  const pm = previousMonth();
  const ready = !!(st.consultantNo && st.clientNo);
  return (
    <div className="space-y-6">
      <PageHeader title="Buchhaltung & Exporte" subtitle="DATEV-Buchungsstapel, E-Rechnung (XRechnung) und SEPA-Zahlungsdateien für Ihre Buchhaltung und Ihr Banking" />
      {sp.fehler && <Alert tone="bad">{sp.fehler}</Alert>}
      {!allowed && <Alert tone="info">Für Exporte und Einstellungen benötigen Sie die Rolle Inhaber, Administrator, Kaufmännisch oder Buchhaltung.</Alert>}
      <Alert tone="warn" title="Fachlich noch nicht abgenommen">Kontenvorschläge, BU-Schlüssel und die steuerliche Abbildung (z. B. Sicherheitseinbehalt, § 13b UStG, fehlender Vorsteuerabzug bei Bauträgern) sind Voreinstellungen. Bitte vor dem ersten Import mit Ihrer Steuerberatung abstimmen.</Alert>

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="DATEV-Export (Buchungsstapel)">
          {!ready && <p className="mb-3 text-sm text-warn">Bitte zuerst Berater- und Mandantennummer unten hinterlegen.</p>}
          <form method="post" action="/api/export/datev" className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">Von<Input type="date" name="from" defaultValue={pm.from} required /></label>
            <label className="text-sm">Bis<Input type="date" name="to" defaultValue={pm.to} required /></label>
            <label className="text-sm sm:col-span-2">Rechnungen
              <Select name="direction" defaultValue={client ? "eingang" : "ausgang"}>
                <option value="eingang">Eingangsrechnungen (Kreditoren)</option>
                <option value="ausgang">Ausgangsrechnungen (Debitoren)</option>
              </Select>
            </label>
            <div className="sm:col-span-2"><button type="submit" disabled={!allowed || !ready} className={buttonClass("primary", "md", "disabled:opacity-50")}>DATEV-Datei herunterladen</button></div>
          </form>
          <p className="mt-3 text-xs text-ink-3">Format EXTF 700, Buchungsstapel, Windows-1252, nicht festgeschrieben. Je Rechnung eine Buchung über den Bruttobetrag mit Kreditor/Debitor, Kostenstelle (Projekt) und Auftragsnummer. Stornorechnungen werden als Gegenbuchung exportiert. Rechnungsentwürfe und abgelehnte Eingangsrechnungen werden nicht exportiert.</p>
        </Panel>
        <Panel title="E-Rechnung">
          <ul className="space-y-2 text-sm">
            <li><Badge tone="ok">verfügbar</Badge> XRechnung (UBL, Standard 3.0) für jede eingereichte Rechnung, Download an der Rechnung. Abschlagsrechnungen werden als Bau-Abschlagsrechnung (Typ 875), Schlussrechnungen als Typ 877 übertragen.</li>
            <li><Badge>noch nicht verfügbar</Badge> ZUGFeRD/Factur-X (PDF mit eingebetteter XML)</li>
            <li><Badge>noch nicht verfügbar</Badge> Import externer E-Rechnungen (XRechnung/ZUGFeRD) per Upload oder E-Mail-Postfach</li>
            <li><Badge>noch nicht verfügbar</Badge> Versand über Peppol</li>
          </ul>
          <p className="mt-3 text-xs text-ink-3">Seit 1.1.2025 müssen Unternehmen E-Rechnungen empfangen können. Ab 1.1.2027 (Vorjahresumsatz über 800.000 €) bzw. 1.1.2028 (alle) müssen inländische B2B-Rechnungen als E-Rechnung ausgestellt werden. Stand der Recherche: Dezember 2026, nicht rechtlich geprüft.</p>
        </Panel>
      </div>

      <ActionForm action={saveAccountingSettingsAction} className="space-y-6">
        <fieldset disabled={!allowed} className="space-y-6">
          <Panel title="DATEV-Einstellungen">
            <div className="grid gap-3 md:grid-cols-4">
              <label className="text-sm">Beraternummer<Input name="consultantNo" inputMode="numeric" defaultValue={st.consultantNo ?? ""} /></label>
              <label className="text-sm">Mandantennummer<Input name="clientNo" inputMode="numeric" defaultValue={st.clientNo ?? ""} /></label>
              <label className="text-sm">Kontenrahmen<Select name="chartOfAccounts" defaultValue={st.chartOfAccounts}><option>SKR03</option><option>SKR04</option></Select></label>
              <label className="text-sm">Sachkontenlänge<Input name="accountLength" type="number" min={4} max={8} defaultValue={st.accountLength} /></label>
              <label className="text-sm">Wirtschaftsjahr beginnt im Monat<Input name="fiscalYearStartMonth" type="number" min={1} max={12} defaultValue={st.fiscalYearStartMonth} /></label>
              <label className="text-sm">Aufwandskonto Eingangsrechnungen<Input name="expenseAccount" inputMode="numeric" defaultValue={st.expenseAccount} /></label>
              <label className="text-sm">Erlöskonto Ausgangsrechnungen<Input name="revenueAccount" inputMode="numeric" defaultValue={st.revenueAccount} /></label>
              <label className="flex items-end gap-2 text-sm"><input type="checkbox" name="inputVatDeductible" value="1" defaultChecked={st.inputVatDeductible} className="mb-3" /> <span className="mb-2">Vorsteuerabzug berechtigt</span></label>
              <label className="text-sm">BU-Schlüssel Vorsteuer 19 %<Input name="buInputVat" defaultValue={st.buInputVat} /></label>
              <label className="text-sm">BU-Schlüssel § 13b (Eingang)<Input name="buInput13b" defaultValue={st.buInput13b} /></label>
              <label className="text-sm">BU-Schlüssel USt 19 %<Input name="buOutputVat" defaultValue={st.buOutputVat} /></label>
              <label className="text-sm">BU-Schlüssel § 13b (Ausgang)<Input name="buOutput13b" defaultValue={st.buOutput13b} /></label>
            </div>
            <p className="mt-2 text-xs text-ink-3">Kreditoren werden ab {st.firstCreditorNo}, Debitoren ab {st.firstDebtorNo} fortlaufend und dauerhaft je Geschäftspartner vergeben. Bauträger mit steuerfreien Wohnungsverkäufen (§ 4 Nr. 9a UStG) sind oft nicht vorsteuerabzugsberechtigt: Haken entfernen, dann wird brutto ohne BU-Schlüssel gebucht. Bei Automatikkonten BU-Schlüssel leer lassen.</p>
          </Panel>
          <Panel title="E-Rechnung: Rechnungskontakt und Käuferreferenz">
            <div className="grid gap-3 md:grid-cols-4">
              <label className="text-sm">Ansprechpartner<Input name="invoiceContactName" defaultValue={st.invoiceContactName ?? ""} /></label>
              <label className="text-sm">Telefon<Input name="invoiceContactPhone" type="tel" defaultValue={st.invoiceContactPhone ?? ""} /></label>
              <label className="text-sm">E-Mail für Rechnungen<Input name="invoiceContactEmail" type="email" defaultValue={st.invoiceContactEmail ?? ""} /></label>
              <label className="text-sm">Käuferreferenz/Leitweg-ID<Input name="buyerReference" defaultValue={st.buyerReference ?? ""} placeholder="leer = Auftragsnummer" /></label>
            </div>
            <p className="mt-2 text-xs text-ink-3">Name, Telefon und E-Mail des Rechnungsstellers sind Pflichtangaben in der XRechnung. Die Käuferreferenz geben Handwerker in E-Rechnungen an Sie an; ohne Angabe wird die Auftragsnummer verwendet.</p>
          </Panel>
          {projects.length > 0 && (
            <Panel title="Kostenstellen je Projekt (KOST1)">
              <div className="grid gap-3 md:grid-cols-2">
                {projects.map((p) => <label key={p.id} className="text-sm">{p.name}<Input name={`kost_${p.id}`} defaultValue={cc[p.id] ?? ""} placeholder="z. B. 1001" /></label>)}
              </div>
            </Panel>
          )}
          <SubmitButton>Einstellungen speichern</SubmitButton>
        </fieldset>
      </ActionForm>

      <Panel title="Exportprotokoll">
        {!runs.length ? <p className="text-sm text-ink-3">Noch keine Exporte.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-left text-xs text-ink-2"><tr className="border-b border-border"><th className="py-1.5">Erstellt</th><th>Art</th><th>Datei</th><th className="text-right">Datensätze</th><th className="text-right">Summe</th><th className="pl-4">Prüfsumme</th></tr></thead>
              <tbody>{runs.map(({ e, user }) => (
                <tr key={e.id} className="border-b border-border/60"><td className="py-1">{formatDate(e.createdAt)} · {user ?? "–"}</td><td>{e.kind === "datev" ? "DATEV" : e.kind === "sepa" ? "SEPA" : e.kind}</td><td className="font-mono text-xs">{e.fileName}</td><td className="text-right tabular-nums">{e.recordCount}</td><td className="text-right tabular-nums">{formatEUR(e.totalCents)}</td><td className="pl-4 font-mono text-[10px] text-ink-3">{e.sha256.slice(0, 16)}…</td></tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
