import Link from "next/link";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/authz";
import { logoutAction, switchOrgAction } from "@/app/actions/auth";
import { Logo } from "@/components/layout/PublicHeader";
import { NavLinks, type NavItem } from "@/components/layout/NavLinks";
import { ORG_KIND } from "@/lib/labels";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const k = user.org.kind;
  const client = k === "client" || k === "both";
  const contractor = k === "contractor" || k === "both";
  const nav: { group?: string; items: NavItem[] }[] = [{ items: [{ href: "/app", label: "Übersicht", exact: true }] }];
  if (client) nav.push({ group: "Auftraggeber", items: [
    { href: "/app/neu", label: "Auftrag erstellen" }, { href: "/app/projekte", label: "Projekte & Controlling" }, { href: "/app/ausschreibungen", label: "Ausschreibungen" },
    { href: "/app/auftraege", label: "Aufträge & Nachträge" }, { href: "/app/rechnungen?sicht=eingang", label: "Rechnungseingang" }, { href: "/app/zahlungen", label: "Zahlungen" }, { href: "/app/buchhaltung", label: "Buchhaltung & Exporte" }, { href: "/app/netzwerk", label: "Handwerkernetzwerk" },
  ] });
  if (contractor) nav.push({ group: "Handwerk", items: [
    { href: "/app/passend", label: "Passende Bauaufträge" }, { href: "/app/einladungen", label: "Einladungen" }, { href: "/app/merkliste", label: "Merkliste" }, { href: "/app/angebote", label: "Meine Angebote" },
    { href: "/app/auftraege?sicht=ausfuehrung", label: "Meine Aufträge" }, { href: "/app/rechnungen?sicht=ausgang", label: "Rechnungen" },
    ...(client ? [] : [{ href: "/app/buchhaltung", label: "Buchhaltung & Exporte" }]),
  ] });
  if (k === "bank") nav.push({ group: "Bank", items: [{ href: "/app/bank", label: "Finanzierte Projekte" }] });
  if (user.isPlatformAdmin) nav.push({ group: "Administration", items: [{ href: "/app/admin", label: "Übersicht" }, { href: "/app/admin/gewerke", label: "Gewerke & Fragen" }, { href: "/app/admin/postausgang", label: "E-Mail-Postausgang" }, { href: "/app/admin/protokoll", label: "Systemprotokoll" }] });
  nav.push({ group: "Konto", items: [{ href: "/app/profil", label: "Unternehmensprofil" }, ...(k !== "bank" && k !== "platform" ? [{ href: "/app/api-zugang", label: "API & Integrationen" }] : []), { href: "/app/benachrichtigungen", label: "Benachrichtigungen" }, { href: "/app/ki-assistenten", label: "KI-Assistenten verbinden" }] });
  const [{ unread }] = await db.select({ unread: sql<number>`count(*)` }).from(schema.notifications).where(and(eq(schema.notifications.organizationId, user.org.id), isNull(schema.notifications.readAt)));

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="px-5 pb-3 pt-5"><Logo /></div>
      <div className="px-3 pb-3">
        <div className="rounded-md border border-border bg-surface px-3 py-2.5 shadow-xs">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-brand text-[12px] font-semibold text-white">{user.org.name.split(/\s+/).filter((w) => /^[A-Za-zÄÖÜäöü]/.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "?"}</span>
            <div className="min-w-0"><div className="truncate text-[13px] font-medium">{user.org.name}</div><div className="truncate text-xs text-ink-3">{ORG_KIND[k]} · {user.name}</div></div>
          </div>
          {user.memberships.length > 1 && (
            <form action={switchOrgAction} className="mt-2 flex gap-1">
              <select name="orgId" defaultValue={user.org.id} className="h-7 min-w-0 flex-1 rounded border border-border bg-surface text-xs">{user.memberships.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
              <button className="rounded border border-border px-2 text-xs">Wechseln</button>
            </form>
          )}
        </div>
      </div>
      <NavLinks nav={nav} unread={Number(unread)} />
      <form action={logoutAction} className="mt-auto border-t border-border p-3"><button className="w-full rounded-sm px-2.5 py-2 text-left text-[13.5px] text-ink-2 hover:bg-subtle hover:text-ink">Abmelden</button></form>
    </div>
  );

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[252px_1fr]">
      <aside className="no-print sticky top-0 hidden h-screen overflow-y-auto border-r border-border bg-surface/60 lg:block">{sidebar}</aside>
      <details className="no-print border-b border-border bg-surface lg:hidden">
        <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3"><Logo /><span className="text-sm text-ink-2">Menü{Number(unread) ? ` · ${unread}` : ""}</span></summary>
        <div className="max-h-[70vh] overflow-y-auto">{sidebar}</div>
      </details>
      <main className="min-w-0 px-4 py-6 md:px-10 md:py-10"><div className="mx-auto max-w-[1320px]">{children}</div></main>
    </div>
  );
}
