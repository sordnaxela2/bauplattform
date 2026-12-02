import Link from "next/link";
import { getSession } from "@/lib/session";
import { buttonClass } from "@/components/ui";

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
      <span className="grid h-7 w-7 place-items-center rounded-md bg-ink text-[13px] text-white">B</span>
      <span>Bauplattform</span>
    </Link>
  );
}

export async function PublicHeader() {
  const s = await getSession();
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-surface/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4">
        <div className="flex items-center gap-6">
          <Logo />
          <nav className="hidden items-center gap-5 text-sm text-ink-2 md:flex">
            <Link href="/leistungen" className="hover:text-ink">Leistungen</Link>
            <Link href="/auftraege" className="hover:text-ink">Bauaufträge finden</Link>
            <Link href="/handwerker" className="hover:text-ink">Handwerker finden</Link>
            <Link href="/loesungen/auftraggeber" className="hover:text-ink">Lösungen</Link>
            <Link href="/preise" className="hover:text-ink">Preise</Link>
          </nav>
        </div>
        <div className="flex items-center gap-2">
          {s ? <Link href="/app" className={buttonClass("primary", "sm")}>Zum Arbeitsbereich</Link> : <>
            <Link href="/login" className={buttonClass("ghost", "sm")}>Anmelden</Link>
            <Link href="/auftrag-erstellen" className={buttonClass("primary", "sm")}>Auftrag erstellen</Link>
          </>}
        </div>
      </div>
      <nav className="flex gap-4 overflow-x-auto border-t border-border px-4 py-2 text-sm text-ink-2 md:hidden">
        <Link href="/leistungen">Leistungen</Link><Link href="/auftraege">Bauaufträge</Link><Link href="/handwerker">Handwerker</Link><Link href="/loesungen/auftraggeber">Lösungen</Link><Link href="/preise">Preise</Link>
      </nav>
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="mt-20 border-t border-border bg-surface">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 text-sm text-ink-2 sm:grid-cols-4">
        <div><Logo /><p className="mt-3 text-xs text-ink-3">Software für Ausschreibung, Vergabe, Abrechnung und Baukostencontrolling. Verträge kommen direkt zwischen Auftraggeber und ausführendem Unternehmen zustande.</p></div>
        <div className="space-y-2"><div className="font-medium text-ink">Plattform</div><Link href="/auftraege" className="block">Bauaufträge</Link><Link href="/handwerker" className="block">Handwerker</Link><Link href="/auftrag-erstellen" className="block">Auftrag erstellen</Link></div>
        <div className="space-y-2"><div className="font-medium text-ink">Lösungen</div><Link href="/loesungen/auftraggeber" className="block">Für Bauherren</Link><Link href="/loesungen/handwerker" className="block">Für Handwerker</Link><Link href="/loesungen/architekten" className="block">Für Architekten</Link><Link href="/loesungen/banken" className="block">Für Banken</Link></div>
        <div className="space-y-2"><div className="font-medium text-ink">Rechtliches</div><span className="block text-ink-3">Impressum (folgt)</span><span className="block text-ink-3">Datenschutz (folgt)</span></div>
      </div>
    </footer>
  );
}
