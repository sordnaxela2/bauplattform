import Link from "next/link";
import { asc, eq, isNull, and } from "drizzle-orm";
import { db, schema } from "@/db";
import { searchMarketplace, type MarketFilters } from "@/modules/tenders/marketplace";
import { Badge, DemoBadge, EmptyState, Input, Select, buttonClass } from "@/components/ui";
import { formatEUR } from "@/lib/money";
import { daysUntil, formatDate } from "@/lib/utils";
import { PROJECT_KINDS, PROPERTY_TYPES, label } from "@/lib/labels";

export const metadata = { title: "Bauaufträge finden" };
export const dynamic = "force-dynamic";

export default async function Marketplace({ searchParams }: { searchParams: Promise<MarketFilters> }) {
  const f = await searchParams;
  const rows = await searchMarketplace(f);
  const trades = await db.select().from(schema.trades).where(and(isNull(schema.trades.parentId), eq(schema.trades.active, true))).orderBy(asc(schema.trades.name));
  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="text-[22px] font-semibold tracking-tight">Bauaufträge finden</h1>
      <p className="mt-1 text-sm text-ink-2">Öffentliche Ausschreibungen von Bauträgern, Bestandshaltern und Architekten. Exakte Adressen und Unterlagen sehen Sie nach der Anmeldung, sofern der Auftraggeber sie freigibt.</p>
      <div className="mt-6 grid gap-6 lg:grid-cols-[260px_1fr]">
        <form className="space-y-3 self-start rounded-lg border border-border bg-surface p-4 lg:sticky lg:top-20" method="get">
          <Input name="q" placeholder="Stichwort" defaultValue={f.q} aria-label="Stichwort" />
          <Select name="trade" defaultValue={f.trade ?? ""} aria-label="Gewerk"><option value="">Alle Gewerke</option>{trades.filter((t) => t.key !== "_generic").map((t) => <option key={t.id} value={t.key}>{t.name}</option>)}</Select>
          <div className="grid grid-cols-[1fr_96px] gap-2"><Input name="plz" placeholder="PLZ" defaultValue={f.plz} inputMode="numeric" maxLength={5} aria-label="PLZ" />
            <Select name="radius" defaultValue={f.radius ?? ""} aria-label="Umkreis"><option value="">Umkreis</option>{[25, 50, 100, 200].map((r) => <option key={r} value={r}>{r} km</option>)}</Select></div>
          <div className="grid grid-cols-2 gap-2"><Input name="minVol" placeholder="Volumen ab €" defaultValue={f.minVol} inputMode="numeric" aria-label="Volumen ab" /><Input name="maxVol" placeholder="bis €" defaultValue={f.maxVol} inputMode="numeric" aria-label="Volumen bis" /></div>
          <Select name="kind" defaultValue={f.kind ?? ""} aria-label="Projektart"><option value="">Alle Projektarten</option>{PROJECT_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
          <Select name="property" defaultValue={f.property ?? ""} aria-label="Immobilienart"><option value="">Alle Immobilienarten</option>{PROPERTY_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
          <Select name="deadline" defaultValue={f.deadline ?? ""} aria-label="Angebotsfrist"><option value="">Jede Angebotsfrist</option><option value="7">mind. 7 Tage offen</option><option value="14">mind. 14 Tage offen</option></Select>
          <Select name="sort" defaultValue={f.sort ?? ""} aria-label="Sortierung"><option value="">Neueste zuerst</option><option value="deadline">Frist läuft bald ab</option><option value="volume">Größtes Volumen</option></Select>
          <div className="flex gap-2"><button className={buttonClass("primary", "sm", "flex-1")}>Filtern</button><Link href="/auftraege" className={buttonClass("ghost", "sm")}>Zurücksetzen</Link></div>
        </form>
        <div>
          <div className="mb-3 text-sm text-ink-3">{rows.length} Ausschreibung{rows.length === 1 ? "" : "en"}</div>
          {!rows.length ? <EmptyState title="Keine passenden Ausschreibungen">Passen Sie die Filter an oder speichern Sie die Suche später als Benachrichtigung.</EmptyState> : (
            <ul className="space-y-3">
              {rows.map((r) => {
                const d = daysUntil(r.t.bidDeadline);
                return (
                  <li key={r.t.id}>
                    <Link href={`/auftraege/${r.t.id}`} className="block rounded-lg border border-border bg-surface p-4 hover:border-border-strong">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2"><Badge tone="brand">{r.trade}</Badge>{r.t.isDemo && <DemoBadge />}{d != null && d <= 7 && <Badge tone="warn">Frist in {d} Tagen</Badge>}</div>
                          <h2 className="mt-2 font-medium leading-snug">{r.t.title}</h2>
                          <div className="mt-1 text-sm text-ink-2">{r.postalCode.slice(0, 2)}xxx {r.city}{r.distanceKm != null ? ` · ${r.distanceKm} km` : ""} · {label(PROJECT_KINDS, r.projectKind)} · {label(PROPERTY_TYPES, r.propertyType)}</div>
                        </div>
                        <div className="text-right text-sm">
                          <div className="font-semibold tabular">{r.t.estimatedVolumeCents ? `ca. ${formatEUR(r.t.estimatedVolumeCents, { compact: true })}` : "Volumen offen"}</div>
                          <div className="text-xs text-ink-3">{r.items} LV-Positionen</div>
                        </div>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-3">
                        <span>Angebotsfrist {formatDate(r.t.bidDeadline)}</span>
                        <span>Ausführung {formatDate(r.t.executionStart)} – {formatDate(r.t.executionEnd)}</span>
                        <span>{r.t.showClientName ? r.client : "Auftraggeber auf Anfrage"}</span>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
