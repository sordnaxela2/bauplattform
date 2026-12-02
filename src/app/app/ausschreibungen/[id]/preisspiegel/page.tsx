import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/authz";
import { can } from "@/lib/permissions";
import { loadComparisonData } from "@/modules/bids/service";
import { compareBids, deviationPct, OUTLIER_THRESHOLD, type CmpBid } from "@/modules/bids/comparison";
import { AppError } from "@/lib/errors";
import { Alert, Badge, PageHeader, Panel, Textarea } from "@/components/ui";
import { StatusBadge } from "@/components/status";
import { ActionForm, SubmitButton } from "@/components/forms";
import { awardAction } from "@/app/actions/tenders";
import { formatEUR, formatQty } from "@/lib/money";
import { formatDate, cn } from "@/lib/utils";

export const metadata = { title: "Preisspiegel" };

export default async function PriceComparison({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ nur?: string }> }) {
  const u = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  let d;
  try { d = await loadComparisonData({ userId: u.id, orgId: u.org.id, role: u.role }, id); } catch (e) { if (e instanceof AppError) notFound(); throw e; }
  const { tender, items, bids, bidItems } = d;
  const cmpBids: CmpBid[] = bids.map(({ bid, org }) => ({ id: bid.id, name: org.name, discountBp: bid.discountBp, cashDiscountBp: bid.cashDiscountBp,
    prices: Object.fromEntries(bidItems.filter((x) => x.bidId === bid.id).map((x) => [x.boqItemId, x.unitPriceCents])) }));
  const cmp = compareBids(items.map((i) => ({ id: i.id, ordinal: i.ordinal, shortText: i.shortText, unit: i.unit, quantity: i.quantity, estUnitPriceCents: i.estUnitPriceCents, itemType: i.itemType })), cmpBids);
  const ranked = [...bids].sort((a, b) => cmp.totals[a.bid.id].rank - cmp.totals[b.bid.id].rank);
  const canAward = can(u.role, "tender.award") && tender.status !== "awarded" && tender.status !== "cancelled";
  const onlyFlagged = sp.nur === "auffaellig";
  const rows = onlyFlagged ? cmp.rows.filter((r) => Object.values(r.cells).some((c) => c.flag === "missing" || c.flag === "low" || c.flag === "high")) : cmp.rows;
  const flagCls = { missing: "bg-bad-soft text-bad", low: "bg-warn-soft", high: "bg-warn-soft", lowest: "font-semibold text-ok" } as const;

  return (
    <div className="space-y-6">
      <PageHeader title="Preisspiegel" subtitle={`${tender.title} · ${bids.length} Angebot(e) · Frist ${formatDate(tender.bidDeadline)}`}
        breadcrumb={[{ href: "/app/ausschreibungen", label: "Ausschreibungen" }, { href: `/app/ausschreibungen/${tender.id}`, label: tender.number }]}
        badges={<StatusBadge status={tender.status} />} />
      {!bids.length && <Alert tone="info">Noch keine Angebote eingegangen.</Alert>}
      {tender.status === "published" && bids.length > 0 && <Alert tone="info">Die Angebotsfrist läuft noch. Bieter können ihre Angebote bis zum Fristende ändern. Vergabe ist trotzdem möglich.</Alert>}
      {bids.length > 0 && (<>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {ranked.map(({ bid, org }) => { const tot = cmp.totals[bid.id]; return (
            <div key={bid.id} className={cn("rounded-lg border bg-surface p-4", tot.rank === 1 ? "border-ok" : "border-border")}>
              <div className="flex items-start justify-between gap-2">
                <div><Badge tone={tot.rank === 1 ? "ok" : "neutral"}>Rang {tot.rank}</Badge><h2 className="mt-1 font-semibold">{org.name}</h2><p className="text-xs text-ink-3">{org.city} · abgegeben {formatDate(bid.submittedAt)} · Version {bid.version}</p></div>
                <StatusBadge status={bid.status} />
              </div>
              <dl className="mt-3 space-y-1 text-sm">
                <div className="flex justify-between"><dt className="text-ink-2">Angebotssumme vor Nachlass</dt><dd className="tabular-nums">{formatEUR(tot.netBeforeDiscountCents)}</dd></div>
                {tot.discountCents > 0 && <div className="flex justify-between"><dt className="text-ink-2">Nachlass {bid.discountBp / 100} %</dt><dd className="tabular-nums">− {formatEUR(tot.discountCents)}</dd></div>}
                <div className="flex justify-between border-t border-border pt-1 font-semibold"><dt>Netto</dt><dd className="tabular-nums">{formatEUR(tot.netCents)}</dd></div>
                {tot.incomplete && <div className="flex justify-between text-bad"><dt>Vergleichswert inkl. {tot.missingCount} fehlender Pos.*</dt><dd className="tabular-nums">{formatEUR(tot.normalizedNetCents)}</dd></div>}
                <div className="flex justify-between text-ink-2"><dt>Differenz zum günstigsten</dt><dd className="tabular-nums">{tot.deltaToLowestCents ? `+ ${formatEUR(tot.deltaToLowestCents)}` : "–"}</dd></div>
                {tot.deltaToEstimateCents != null && <div className="flex justify-between text-ink-2"><dt>Abweichung zur Kostenschätzung</dt><dd className="tabular-nums">{tot.deltaToEstimateCents > 0 ? "+" : ""}{formatEUR(tot.deltaToEstimateCents)}{cmp.estimateCents ? ` (${deviationPct(tot.netCents, cmp.estimateCents)} %)` : ""}</dd></div>}
                {bid.cashDiscountBp > 0 && <div className="flex justify-between text-ink-2"><dt>Skonto</dt><dd>{bid.cashDiscountBp / 100} % / {bid.cashDiscountDays ?? "–"} Tage</dd></div>}
                <div className="flex justify-between text-ink-2"><dt>Auffällige Preise</dt><dd>{tot.flaggedCount}</dd></div>
                <div className="flex justify-between text-ink-2"><dt>Ausführung</dt><dd>{formatDate(bid.executionStart)} – {formatDate(bid.executionEnd)}</dd></div>
              </dl>
              {bid.deviations && <p className="mt-2 rounded bg-warn-soft p-2 text-xs"><b>Abweichungen/Vorbehalte:</b> {bid.deviations}</p>}
              {bid.notes && <p className="mt-2 text-xs text-ink-2">{bid.notes}</p>}
              {canAward && bid.status === "submitted" && (
                <details className="mt-3 rounded-md border border-border">
                  <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-brand">Auftrag an {org.name} vergeben …</summary>
                  <ActionForm action={awardAction.bind(null, bid.id)} redirectTo="/app/auftraege/{data}?neu=1" className="space-y-2 px-3 pb-3">
                    <label className="block text-xs font-medium" htmlFor={`note-${bid.id}`}>Vergabevermerk (Pflicht) – Begründung der Entscheidung</label>
                    <Textarea id={`note-${bid.id}`} name="awardNote" rows={3} required minLength={10} defaultValue={tot.rank === 1 && !tot.incomplete ? "Wirtschaftlichstes vollständiges Angebot; Einheitspreise geprüft, keine wesentlichen Vorbehalte." : ""} />
                    <label className="flex items-center gap-2 text-xs"><input type="checkbox" name="rc13b" /> Steuerschuldnerschaft des Leistungsempfängers (§ 13b UStG)</label>
                    {tot.incomplete && <p className="text-xs text-bad">Achtung: Dieses Angebot enthält {tot.missingCount} unbepreiste Position(en). Diese werden nicht Vertragsbestandteil.</p>}
                    <p className="text-xs text-ink-2">Mit der Vergabe wird ein Vertrag (Version 1, unveränderbar) erstellt. Die übrigen Bieter erhalten automatisch eine Absage (Benachrichtigung in der Plattform; keine E-Mail in dieser Umgebung).</p>
                    <SubmitButton size="sm" pendingText="Wird vergeben …">Verbindlich vergeben</SubmitButton>
                  </ActionForm>
                </details>
              )}
            </div>
          ); })}
        </div>
        <p className="text-xs text-ink-3">* Fehlende Positionen werden für den Vergleich mit dem Median der übrigen Angebote (bzw. der Kostenschätzung) bewertet. Das ist nur ein Vergleichswert und nicht Bestandteil des Angebots. Auffällig: Abweichung von mehr als {OUTLIER_THRESHOLD * 100} % vom Median.</p>

        <Panel title="Positionsvergleich" actions={<Link href={onlyFlagged ? "?" : "?nur=auffaellig"} className="text-sm text-brand hover:underline">{onlyFlagged ? "Alle Positionen" : "Nur auffällige Positionen"}</Link>} padded={false}>
          <div className="max-h-[70vh] overflow-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="sticky top-0 z-[1] border-b border-border bg-surface text-left text-xs text-ink-3">
                <tr><th className="px-2 py-2">OZ</th><th className="px-2 py-2">Kurztext</th><th className="px-2 py-2 text-right">Menge</th><th className="px-2 py-2 text-right">Schätzung EP</th>
                  {ranked.map(({ bid, org }) => <th key={bid.id} className="px-2 py-2 text-right">{org.name}<span className="block font-normal">EP / GP</span></th>)}</tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((r) => (
                  <tr key={r.item.id} className={r.item.itemType !== "normal" ? "text-ink-3" : ""}>
                    <td className="px-2 py-1.5 font-mono text-xs">{r.item.ordinal}</td>
                    <td className="max-w-[320px] px-2 py-1.5">{r.item.shortText}{r.item.itemType !== "normal" && <Badge className="ml-1">{r.item.itemType === "contingency" ? "Bedarf" : "Alternativ"}</Badge>}</td>
                    <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{formatQty(r.item.quantity)} {r.item.unit}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-ink-3">{formatEUR(r.item.estUnitPriceCents)}</td>
                    {ranked.map(({ bid }) => { const c = r.cells[bid.id]; return (
                      <td key={bid.id} className={cn("whitespace-nowrap px-2 py-1.5 text-right tabular-nums", c?.flag && flagCls[c.flag])} title={c?.flag === "missing" ? "nicht angeboten" : c?.flag === "low" ? "auffällig niedrig" : c?.flag === "high" ? "auffällig hoch" : undefined}>
                        {c?.unitPriceCents == null ? "fehlt" : <>{formatEUR(c.unitPriceCents)}<span className="block text-xs text-ink-3">{formatEUR(c.totalCents)}</span></>}
                      </td>
                    ); })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </>)}
    </div>
  );
}
