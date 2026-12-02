"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";

export type NavItem = { href: string; label: string; exact?: boolean };

export function NavLinks({ nav, unread }: { nav: { group?: string; items: NavItem[] }[]; unread: number }) {
  const path = usePathname();
  const sp = useSearchParams();
  const isActive = (i: NavItem) => {
    const [p, q] = i.href.split("?");
    if (i.exact) return path === p;
    if (!(path === p || path.startsWith(p + "/"))) return false;
    if (q) { const [k, v] = q.split("="); return sp.get(k) === v; }
    return true;
  };
  return (
    <nav className="space-y-4 px-3 pb-4">
      {nav.map((g, gi) => (
        <div key={gi}>
          {g.group && <div className="px-3 pb-1 text-[11px] font-medium uppercase tracking-wide text-ink-3">{g.group}</div>}
          {g.items.map((i) => (
            <Link key={i.href} href={i.href} className={cn("flex items-center justify-between rounded-md px-3 py-1.5 text-[13.5px]", isActive(i) ? "bg-brand-soft font-medium text-brand-ink" : "text-ink-2 hover:bg-subtle hover:text-ink")}>
              {i.label}{i.href === "/app/benachrichtigungen" && unread > 0 && <span className="rounded-full bg-brand px-1.5 text-[11px] text-white">{unread}</span>}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}
