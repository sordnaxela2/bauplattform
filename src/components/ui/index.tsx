import { EmptyPlan } from "@/components/illustrations";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

type BtnVariant = "primary" | "secondary" | "ghost" | "danger" | "success";
const btn: Record<BtnVariant, string> = {
  primary: "bg-brand text-white hover:bg-brand-ink border-transparent shadow-xs",
  secondary: "bg-surface text-ink border-border hover:border-border-strong hover:bg-subtle shadow-xs",
  ghost: "bg-transparent text-ink-2 border-transparent hover:bg-subtle",
  danger: "bg-surface text-bad border-border hover:bg-bad-soft shadow-xs",
  success: "bg-ok text-white border-transparent hover:opacity-90 shadow-xs",
};
const size = { sm: "h-8 px-3 text-[13px]", md: "h-9 px-4 text-sm", lg: "h-11 px-5 text-[15px]" };
export function buttonClass(variant: BtnVariant = "primary", s: keyof typeof size = "md", extra?: string) {
  return cn("inline-flex items-center justify-center gap-2 rounded-md border font-medium transition-[color,background-color,border-color,box-shadow] duration-150 disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap", btn[variant], size[s], extra);
}
export function Button({ variant = "primary", size: s = "md", className, ...p }: ComponentProps<"button"> & { variant?: BtnVariant; size?: keyof typeof size }) {
  return <button className={buttonClass(variant, s, className)} {...p} />;
}
export function LinkButton({ variant = "primary", size: s = "md", className, ...p }: ComponentProps<typeof Link> & { variant?: BtnVariant; size?: keyof typeof size }) {
  return <Link className={buttonClass(variant, s, className)} {...p} />;
}

export const inputClass = "h-10 w-full rounded-md border border-border bg-surface px-3 text-sm shadow-xs outline-none transition-[border-color,box-shadow] hover:border-border-strong focus:border-brand focus:ring-4 focus:ring-brand/10 placeholder:text-ink-3 disabled:bg-subtle";
export function Input({ className, ...p }: ComponentProps<"input">) { return <input className={cn(inputClass, className)} {...p} />; }
export function Textarea({ className, ...p }: ComponentProps<"textarea">) { return <textarea className={cn(inputClass, "h-auto min-h-[88px] py-2", className)} {...p} />; }
export function Select({ className, ...p }: ComponentProps<"select">) { return <select className={cn(inputClass, "pr-8", className)} {...p} />; }

export function Field({ label, hint, error, children, required, className }: { label: ReactNode; hint?: ReactNode; error?: string | null; children: ReactNode; required?: boolean; className?: string }) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-1.5 block text-[13px] font-medium text-ink">{label}{required && <span className="text-bad"> *</span>}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-ink-3">{hint}</span>}
      {error && <span className="mt-1 block text-xs text-bad">{error}</span>}
    </label>
  );
}

type Tone = "neutral" | "brand" | "ok" | "warn" | "bad" | "info";
const tones: Record<Tone, string> = {
  neutral: "bg-subtle text-ink-2 border-transparent", brand: "bg-brand-soft text-brand-ink border-transparent", ok: "bg-ok-soft text-ok border-transparent",
  warn: "bg-warn-soft text-warn border-transparent", bad: "bg-bad-soft text-bad border-transparent", info: "bg-info-soft text-info border-transparent",
};
export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11.5px] font-medium leading-[18px] whitespace-nowrap", tones[tone], className)}>{children}</span>;
}

export function DemoBadge() { return <Badge tone="warn">Demodaten</Badge>; }
export function NotAvailable({ children = "Noch nicht verfügbar" }: { children?: ReactNode }) {
  return <span title="Diese Funktion ist noch nicht umgesetzt" className="inline-flex items-center rounded-md border border-dashed border-border-strong px-2 py-1 text-xs text-ink-3">{children}</span>;
}

export function Panel({ title, actions, children, className, padded = true }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; padded?: boolean }) {
  return (
    <section className={cn("rounded-lg border border-border bg-surface shadow-card", className)}>
      {(title || actions) && <header className="flex min-h-[52px] items-center justify-between gap-3 border-b border-border px-5 py-3"><h2 className="text-[14px] font-semibold">{title}</h2><div className="flex items-center gap-2">{actions}</div></header>}
      <div className={padded ? "p-5" : ""}>{children}</div>
    </section>
  );
}

export function PageHeader({ title, subtitle, actions, breadcrumb, badges }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; breadcrumb?: { href: string; label: string }[]; badges?: ReactNode }) {
  return (
    <div className="mb-8">
      {breadcrumb && <nav className="mb-2 flex flex-wrap items-center gap-1 text-xs text-ink-3">{breadcrumb.map((b, i) => <span key={b.href} className="flex items-center gap-1">{i > 0 && <span>/</span>}<Link href={b.href} className="hover:text-ink">{b.label}</Link></span>)}</nav>}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2"><h1 className="text-[22px] font-semibold tracking-tight">{title}</h1>{badges}</div>
          {subtitle && <p className="mt-1 text-sm text-ink-2">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "ok" | "warn" | "bad" }) {
  return (
    <div className="min-w-0">
      <div className="text-[12.5px] text-ink-3">{label}</div>
      <div className={cn("mt-1 text-[22px] font-semibold tracking-tight tabular truncate", tone === "ok" && "text-ok", tone === "warn" && "text-warn", tone === "bad" && "text-bad")}>{value}</div>
      {sub && <div className="text-xs text-ink-3">{sub}</div>}
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border-strong bg-surface px-6 py-12 text-center">
      <EmptyPlan className="mb-4 h-20 w-28" />
      <div className="font-medium">{title}</div>
      {children && <div className="mt-1 max-w-md text-sm text-ink-2">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Alert({ tone = "info", title, children }: { tone?: "info" | "warn" | "bad" | "ok"; title?: ReactNode; children?: ReactNode }) {
  const t = { info: "bg-info-soft border-info/15 text-info", warn: "bg-warn-soft border-warn/15 text-warn", bad: "bg-bad-soft border-bad/15 text-bad", ok: "bg-ok-soft border-ok/15 text-ok" }[tone];
  return <div className={cn("rounded-md border px-3.5 py-2.5 text-sm", t)}>{title && <div className="font-medium">{title}</div>}{children && <div className={title ? "mt-0.5 opacity-90" : ""}>{children}</div>}</div>;
}

export function Tabs({ items, active }: { items: { href: string; label: ReactNode; key: string }[]; active: string }) {
  return (
    <div className="mb-6 flex gap-5 overflow-x-auto border-b border-border">
      {items.map((i) => (
        <Link key={i.key} href={i.href} className={cn("-mb-px whitespace-nowrap border-b-2 px-0.5 py-2.5 text-sm transition-colors", i.key === active ? "border-ink font-medium text-ink" : "border-transparent text-ink-2 hover:text-ink")}>{i.label}</Link>
      ))}
    </div>
  );
}

export function KeyValue({ items }: { items: [ReactNode, ReactNode][] }) {
  return <dl className="grid grid-cols-[minmax(120px,auto)_1fr] gap-x-4 gap-y-2 text-sm">{items.map(([k, v], i) => <div key={i} className="contents"><dt className="text-ink-3">{k}</dt><dd className="min-w-0 break-words">{v ?? "–"}</dd></div>)}</dl>;
}

export function Progress({ value, tone = "brand" }: { value: number; tone?: "brand" | "ok" | "warn" | "bad" }) {
  const c = { brand: "bg-brand", ok: "bg-ok", warn: "bg-warn", bad: "bg-bad" }[tone];
  return <div className="h-1.5 w-full overflow-hidden rounded-full bg-subtle"><div className={cn("h-full rounded-full", c)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></div>;
}
