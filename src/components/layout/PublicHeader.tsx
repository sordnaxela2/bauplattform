import Link from "next/link";
import { BRAND } from "@/lib/brand";
import { BrandMark } from "@/components/BrandMark";
import { getSession } from "@/lib/session";
import { buttonClass } from "@/components/ui";

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
      <BrandMark size={28} />
      <span className="text-[15px]">{BRAND.name}</span>
    </Link>
  );
}

export async function PublicHeader() {
  const s = await getSession();
  return (
    <header className="sticky top-0 z-30 border-b border-border/70 bg-surface/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 md:px-6">
        <div className="flex items-center gap-8">
          <Logo />
          <nav className="hidden items-center gap-6 text-[13.5px] text-ink-2 md:flex">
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
    <footer className="mt-24 border-t border-border bg-surface">
      <div aria-hidden className="h-1 bg-[linear-gradient(90deg,var(--color-brand),var(--color-highlight))]" />
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 text-[13.5px] text-ink-2 sm:grid-cols-4 md:px-6">
        <div><Logo /><p className="mt-3 text-xs text-ink-3">Software für Ausschreibung, Vergabe, Abrechnung und Baukostencontrolling. Verträge kommen direkt zwischen Auftraggeber und ausführendem Unternehmen zustande.</p></div>
        <div className="space-y-2"><div className="font-medium text-ink">Plattform</div><Link href="/auftraege" className="block hover:text-ink">Bauaufträge</Link><Link href="/handwerker" className="block hover:text-ink">Handwerker</Link><Link href="/auftrag-erstellen" className="block hover:text-ink">Auftrag erstellen</Link></div>
        <div className="space-y-2"><div className="font-medium text-ink">Lösungen</div><Link href="/loesungen/auftraggeber" className="block hover:text-ink">Für Bauherren</Link><Link href="/loesungen/handwerker" className="block hover:text-ink">Für Handwerker</Link><Link href="/loesungen/architekten" className="block hover:text-ink">Für Architekten</Link><Link href="/loesungen/banken" className="block hover:text-ink">Für Banken</Link></div>
        <div className="space-y-2"><div className="font-medium text-ink">Rechtliches</div><span className="block text-ink-3">Impressum (folgt)</span><span className="block text-ink-3">Datenschutz (folgt)</span></div>
      </div>
      <div className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-5 text-xs text-ink-3 md:px-6">
          <span>© {new Date().getFullYear()} {BRAND.name} · {BRAND.claim}</span>
          <span>Testphase: Es werden keine E-Mails versendet und keine Zahlungen ausgelöst.</span>
        </div>
      </div>
    </footer>
  );
}
