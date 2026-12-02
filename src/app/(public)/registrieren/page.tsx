import Link from "next/link";
import { RegisterForm } from "./RegisterForm";
import { AuthAside } from "@/components/AuthAside";

export const metadata = { title: "Registrieren" };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string; rolle?: string }> }) {
  const { next, rolle } = await searchParams;
  return (
    <div className="mx-auto grid max-w-5xl gap-10 px-4 py-12 md:py-16 lg:grid-cols-[1fr_480px] lg:items-start">
      <AuthAside />
      <div className="rounded-xl border border-border bg-surface p-6 shadow-card md:p-8">
      <h1 className="text-[22px] font-semibold tracking-tight">Kostenlos registrieren</h1>
      <p className="mt-1 text-sm text-ink-2">Bereits registriert? <Link href={`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="text-brand">Anmelden</Link></p>
      <RegisterForm next={next} defaultKind={rolle === "handwerker" ? "contractor" : "client"} />
      </div>
    </div>
  );
}
