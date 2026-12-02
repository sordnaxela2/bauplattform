"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";
import { Bell, Bookmark, Bot, Building2, Calculator, ClipboardList, FileText, FolderKanban, Gavel, Inbox, KeyRound, LayoutDashboard, Mail, Plus, Receipt, ScrollText, Search, Send, Settings, Users, Wallet, type LucideIcon } from "lucide-react";

/** Symbole je Menüpunkt (Pfad ohne Query). */
const ICONS: Record<string, LucideIcon> = {
  "/app": LayoutDashboard, "/app/neu": Plus, "/app/projekte": FolderKanban, "/app/ausschreibungen": Gavel, "/app/auftraege": ClipboardList,
  "/app/rechnungen": Receipt, "/app/zahlungen": Wallet, "/app/buchhaltung": Calculator, "/app/netzwerk": Users, "/app/passend": Search,
  "/app/einladungen": Inbox, "/app/merkliste": Bookmark, "/app/angebote": Send, "/app/bank": Building2, "/app/admin": Settings,
  "/app/admin/gewerke": ScrollText, "/app/admin/postausgang": Mail, "/app/admin/protokoll": FileText, "/app/profil": Building2,
  "/app/api-zugang": KeyRound, "/app/benachrichtigungen": Bell, "/app/ki-assistenten": Bot,
};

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
            <Link key={i.href} href={i.href} className={cn("group flex items-center gap-2.5 rounded-sm px-2.5 py-[7px] text-[13.5px] transition-colors", isActive(i) ? "bg-brand-soft font-medium text-brand-ink" : "text-ink-2 hover:bg-subtle/70 hover:text-ink")}>
              {(() => { const I = ICONS[i.href.split("?")[0]]; return I ? <I className={cn("h-4 w-4 shrink-0", isActive(i) ? "text-brand" : "text-ink-3 group-hover:text-ink-2")} strokeWidth={1.8} /> : null; })()}
              <span className="min-w-0 flex-1 truncate">{i.label}</span>{i.href === "/app/benachrichtigungen" && unread > 0 && <span className="min-w-5 rounded-full bg-brand px-1.5 text-center text-[11px] font-medium leading-[18px] text-white">{unread}</span>}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}
