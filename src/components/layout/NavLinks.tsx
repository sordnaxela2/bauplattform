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
    <nav className="space-y-5 px-3 pb-4">
      {nav.map((g, gi) => (
        <div key={gi}>
          {g.group && <div className="px-2.5 pb-1.5 text-[11.5px] font-medium text-ink-3">{g.group}</div>}
          {g.items.map((i) => (
            <Link key={i.href} href={i.href} className={cn("flex items-center justify-between rounded-sm px-2.5 py-[7px] text-[13.5px] transition-colors", isActive(i) ? "bg-subtle font-medium text-ink" : "text-ink-2 hover:bg-subtle/70 hover:text-ink")}>
              {i.label}{i.href === "/app/benachrichtigungen" && unread > 0 && <span className="min-w-5 rounded-full bg-brand px-1.5 text-center text-[11px] font-medium leading-[18px] text-white">{unread}</span>}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}
