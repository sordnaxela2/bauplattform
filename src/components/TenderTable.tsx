import Link from "next/link";
import type { ReactNode } from "react";
import { DemoBadge } from "@/components/ui";
import { formatEUR } from "@/lib/money";
import { formatDate, daysUntil } from "@/lib/utils";

export type TenderRow = { id: string; title: string; trade: string; city: string; postalCode?: string; deadline: Date | null; volumeCents: number | null; showBudget?: boolean; isDemo?: boolean; distanceKm?: number | null; extra?: ReactNode; action?: ReactNode; href?: string };

export function TenderTable({ rows, empty }: { rows: TenderRow[]; empty: ReactNode }) {
  if (!rows.length) return <div className="rounded-lg border border-dashed border-border-strong bg-surface p-8 text-center text-sm text-ink-2">{empty}</div>;
  return (
    <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
      {rows.map((r) => { const d = daysUntil(r.deadline); return (
        <li key={r.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <Link href={r.href ?? `/auftraege/${r.id}`} className="font-medium text-brand hover:underline">{r.title}</Link> {r.isDemo && <DemoBadge />}
            <p className="text-xs text-ink-3">{r.trade} · {r.postalCode ? `${r.postalCode.slice(0, 2)}xxx ` : ""}{r.city}{r.distanceKm != null ? ` · ca. ${r.distanceKm} km` : ""}{r.showBudget !== false && r.volumeCents ? ` · ca. ${formatEUR(r.volumeCents, { compact: true })}` : ""}</p>
            {r.extra}
          </div>
          <div className="text-sm sm:w-36 sm:text-right">Frist {formatDate(r.deadline)}{d != null && <span className={`block text-xs ${d < 0 ? "text-ink-3" : d < 3 ? "text-bad" : "text-ink-3"}`}>{d < 0 ? "abgelaufen" : `noch ${d} Tage`}</span>}</div>
          {r.action && <div className="sm:w-44 sm:text-right">{r.action}</div>}
        </li>
      ); })}
    </ul>
  );
}
