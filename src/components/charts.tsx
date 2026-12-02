"use client";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const eur = (c: number) => new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(c / 100);
const short = (c: number) => { const v = c / 100; return Math.abs(v) >= 1e6 ? `${(v / 1e6).toLocaleString("de-DE", { maximumFractionDigits: 1 })} Mio.` : Math.abs(v) >= 1e3 ? `${Math.round(v / 1e3)} Tsd.` : String(Math.round(v)); };
const axis = { fontSize: 11, fill: "var(--color-ink-3)" };

/** Budget, Prognose und geprüft abgerechnet je Budgetzeile. Werte in Cent. */
export function BudgetChart({ data }: { data: { label: string; budget: number; forecast: number; approved: number }[] }) {
  return (
    <div className="h-72 w-full" role="img" aria-label="Budget, Prognose und abgerechnete Kosten je Gewerk">
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, left: 8, bottom: 40 }} barGap={2}>
          <CartesianGrid vertical={false} stroke="var(--color-border)" />
          <XAxis dataKey="label" tick={axis} interval={0} angle={-30} textAnchor="end" height={60} tickFormatter={(v: string) => (v.length > 16 ? `${v.slice(0, 15)}…` : v)} />
          <YAxis tick={axis} tickFormatter={short} width={56} axisLine={false} tickLine={false} />
          <Tooltip formatter={(v) => eur(Number(v))} contentStyle={{ fontSize: 12, borderRadius: 6, border: "1px solid var(--color-border)" }} />
          <Legend wrapperStyle={{ fontSize: 12 }} verticalAlign="top" height={28} />
          <Bar dataKey="budget" name="Budget" fill="#b9c6e8" radius={[2, 2, 0, 0]} />
          <Bar dataKey="forecast" name="Prognose" fill="#1f4fd1" radius={[2, 2, 0, 0]} />
          <Bar dataKey="approved" name="Geprüft abgerechnet" fill="#137a43" radius={[2, 2, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CashflowChart({ data }: { data: { month: string; paid: number; due: number }[] }) {
  return (
    <div className="h-56 w-full" role="img" aria-label="Zahlungen und offene Fälligkeiten je Monat">
      <ResponsiveContainer>
        <BarChart data={data.map((d) => ({ ...d, label: new Date(`${d.month}-01`).toLocaleDateString("de-DE", { month: "short", year: "2-digit" }) }))} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--color-border)" />
          <XAxis dataKey="label" tick={axis} />
          <YAxis tick={axis} tickFormatter={short} width={56} axisLine={false} tickLine={false} />
          <Tooltip formatter={(v) => eur(Number(v))} contentStyle={{ fontSize: 12, borderRadius: 6 }} />
          <Legend wrapperStyle={{ fontSize: 12 }} verticalAlign="top" height={28} />
          <Bar dataKey="paid" name="Bezahlt (brutto)" stackId="a" fill="#137a43" />
          <Bar dataKey="due" name="Offen fällig (brutto)" stackId="a" fill="#d9a54a" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
