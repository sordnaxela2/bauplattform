import Link from "next/link";
import { RegisterForm } from "./RegisterForm";

export const metadata = { title: "Registrieren" };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string; rolle?: string }> }) {
  const { next, rolle } = await searchParams;
  return (
    <div className="mx-auto max-w-lg px-4 py-14">
      <h1 className="text-[22px] font-semibold tracking-tight">Kostenlos registrieren</h1>
      <p className="mt-1 text-sm text-ink-2">Bereits registriert? <Link href={`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="text-brand">Anmelden</Link></p>
      <RegisterForm next={next} defaultKind={rolle === "handwerker" ? "contractor" : "client"} />
    </div>
  );
}
