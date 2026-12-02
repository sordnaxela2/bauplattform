import { requireUser } from "@/lib/authz";
import { can } from "@/lib/permissions";
import { getAccountingSettings, exportLog } from "@/modules/accounting/service";
import { DEFAULT_ACCOUNTS } from "@/modules/accounting/datev";
import { Alert, Badge, Input, PageHeader, Panel, Select, buttonClass } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/forms";
import { saveAccountingSettingsAction } from "@/app/actions/accounting";
import { formatEUR } from "@/lib/money";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Buchhaltung & Exporte" };
const KIND: Record<string, string> = { datev: "DATEV-Buchungsstapel", sepa: "SEPA-Überweisungen", xrechnung: "XRechnung", excel: "Rechnungsbuch (Excel)" };

export default async function Accounting({ searchParams }: { searchParams: Promise<{ fehler?: string }> }) {
  const u = await requireUser();
  const sp = await searchParams;
  if (!can(u.role, "accounting.export")) return <Alert tone="warn">Für Buchhaltungsexporte fehlt Ihnen die Berechtigung (Inhaber, Kaufmännisch oder Buchhaltung).</Alert>;
  const st = await getAccountingSettings(u.org.id);
  const log = await exportLog(u.org.id);
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth() - 1, 1), last = new Date(now.getFullYear(), now.getMonth(), 0);
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const client = u.org.kind === "client" || u.org.kind === "both";
  const contractor = u.org.kind === "contractor" || u.org.kind === "both";
  const defDir = client ? "eingang" : "ausgang";
  return (
    <div className="space-y-6">
      <PageHeader title="Buchhaltung & Exporte" subtitle="Übergabe an Steuerberatung, Finanzbuchhaltung und Bank" />
      {sp.fehler && <Alert tone="bad">{sp.fehler}</Alert>}

      <Panel title="Exportieren">
        <form action="/api/buchhaltung/datev" method="get" className="grid gap-3 md:grid-cols-[1fr_1fr_1fr_auto_auto] md:items-end">
          <label className="text-sm">Rechnungen<Select name="richtung" defaultValue={defDir}>{client && <option value="eingang">Eingangsrechnungen (Kreditoren)</option>}{contractor && <option value="ausgang">Ausgangsrechnungen (Debitoren)</option>}</Select></label>
          <label className="text-sm">von (Rechnungsdatum)<Input type="date" name="von" defaultValue={iso(first)} required /></label>
          <label className="text-sm">bis<Input type="date" name="bis" defaultValue={iso(last)} required /></label>
          <button className={buttonClass("primary")} disabled={!st.consultantNo || !st.clientNo}>DATEV-Export (CSV)</button>
          <button formAction="/api/buchhaltung/rechnungsbuch" className={buttonClass("secondary")}>Rechnungsbuch (Excel)</button>
        </form>
        {(!st.consultantNo || !st.clientNo) && <p className="mt-2 text-sm text-warn">Für den DATEV-Export bitte unten Berater- und Mandantennummer hinterlegen.</p>}
        <ul className="mt-4 space-y-1 text-xs text-ink-3">
          <li><b className="text-ink-2">DATEV:</b> Format EXTF 700, Buchungsstapel. Je Rechnung eine Buchung auf das Personenkonto (wird automatisch vergeben), Kostenstelle 1 = Projekt, Kostenstelle 2 = DIN-276-Kostengruppe, Fälligkeit in Belegfeld 2. § 13b-Rechnungen auf die Automatikkonten. Vor dem ersten Import Konten und BU-Schlüssel mit Ihrer Steuerberatung abstimmen.</li>
          <li><b className="text-ink-2">E-Rechnung:</b> XRechnung je Rechnung auf der Rechnungsseite (seit 2025 Empfangspflicht, Ausstellungspflicht ab 2027 bzw. 2028).</li>
          <li><b className="text-ink-2">SEPA:</b> Überweisungsdatei (pain.001.001.09) für freigegebene Rechnungen unter <a href="/app/zahlungen" className="text-brand hover:underline">Zahlungen</a>.</li>
        </ul>
      </Panel>

      <Panel title="DATEV-Einstellungen">
        <ActionForm action={saveAccountingSettingsAction} className="space-y-3">
          <div className="grid gap-3 md:grid-cols-4">
            <label className="text-sm">Kontenrahmen<Select name="chart" defaultValue={st.chart}><option value="SKR03">SKR 03</option><option value="SKR04">SKR 04</option></Select></label>
            <label className="text-sm">Beraternummer<Input name="consultantNo" inputMode="numeric" defaultValue={st.consultantNo ?? ""} placeholder="z. B. 1234567" /></label>
            <label className="text-sm">Mandantennummer<Input name="clientNo" inputMode="numeric" defaultValue={st.clientNo ?? ""} placeholder="z. B. 10001" /></label>
            <label className="text-sm">Beginn Wirtschaftsjahr (Monat)<Input name="fyStart" inputMode="numeric" defaultValue={st.fiscalYearStartMonth} /></label>
            <label className="text-sm">Sachkontenlänge<Input name="accountLength" inputMode="numeric" defaultValue={st.accountLength} /></label>
            {client && <>
              <label className="text-sm">Aufwand Fremdleistungen<Input name="expenseAccount" defaultValue={st.expenseAccount} /></label>
              <label className="text-sm">Aufwand § 13b (Automatik)<Input name="expenseAccount13b" defaultValue={st.expenseAccount13b} /></label>
              <label className="text-sm">Erster Kreditor<Input name="firstCreditorNo" inputMode="numeric" defaultValue={st.firstCreditorNo} /></label>
            </>}
            {!client && <><input type="hidden" name="expenseAccount" value={st.expenseAccount} /><input type="hidden" name="expenseAccount13b" value={st.expenseAccount13b} /><input type="hidden" name="firstCreditorNo" value={st.firstCreditorNo} /></>}
            {contractor && <>
              <label className="text-sm">Erlöse 19 % (Automatik)<Input name="revenueAccount" defaultValue={st.revenueAccount} /></label>
              <label className="text-sm">Erlöse § 13b<Input name="revenueAccount13b" defaultValue={st.revenueAccount13b} /></label>
              <label className="text-sm">Erster Debitor<Input name="firstDebtorNo" inputMode="numeric" defaultValue={st.firstDebtorNo} /></label>
            </>}
            {!contractor && <><input type="hidden" name="revenueAccount" value={st.revenueAccount} /><input type="hidden" name="revenueAccount13b" value={st.revenueAccount13b} /><input type="hidden" name="firstDebtorNo" value={st.firstDebtorNo} /></>}
          </div>
          <p className="text-xs text-ink-3">Standardkonten SKR 03: Fremdleistungen {DEFAULT_ACCOUNTS.SKR03.expense} (BU 9 = 19 % Vorsteuer), § 13b {DEFAULT_ACCOUNTS.SKR03.expense13b}, Erlöse {DEFAULT_ACCOUNTS.SKR03.revenue}. SKR 04: {DEFAULT_ACCOUNTS.SKR04.expense} / {DEFAULT_ACCOUNTS.SKR04.expense13b} / {DEFAULT_ACCOUNTS.SKR04.revenue}. Leere Felder werden beim Wechsel des Kontenrahmens mit den Standardkonten belegt.</p>
          <SubmitButton size="sm">Einstellungen speichern</SubmitButton>
        </ActionForm>
      </Panel>

      <Panel title="Exportprotokoll" padded={false}>
        {!log.length ? <p className="p-4 text-sm text-ink-3">Noch keine Exporte.</p> : (
          <table className="w-full text-sm">
            <thead className="bg-subtle text-left text-xs text-ink-2"><tr><th className="px-3 py-2">Zeitpunkt</th><th className="px-3 py-2">Art</th><th className="px-3 py-2">Zeitraum</th><th className="px-3 py-2 text-right">Belege</th><th className="px-3 py-2 text-right">Summe</th><th className="px-3 py-2">Datei</th><th className="px-3 py-2">von</th></tr></thead>
            <tbody className="divide-y divide-border">
              {log.map(({ e, user }) => (
                <tr key={e.id}><td className="px-3 py-2">{e.createdAt.toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" })}</td><td className="px-3 py-2"><Badge>{KIND[e.kind] ?? e.kind}</Badge></td>
                  <td className="px-3 py-2">{e.periodFrom ? `${formatDate(e.periodFrom)}${e.periodTo && e.periodTo !== e.periodFrom ? ` – ${formatDate(e.periodTo)}` : ""}` : "–"}</td>
                  <td className="px-3 py-2 text-right">{e.itemCount}</td><td className="px-3 py-2 text-right tabular-nums">{formatEUR(e.totalCents)}</td>
                  <td className="px-3 py-2 font-mono text-xs" title={`SHA-256 ${e.sha256}`}>{e.fileName}</td><td className="px-3 py-2 text-ink-3">{user}</td></tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </div>
  );
}
