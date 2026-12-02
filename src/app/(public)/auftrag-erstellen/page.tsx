import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";

/** Öffentlicher Einstieg in die Auftragserstellung. Angemeldet → Wizard; sonst Registrierung mit Rücksprung. */
export default async function StartOrder({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const qs = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]).toString();
  const target = `/app/neu${qs ? `?${qs}` : ""}`;
  const s = await getSession();
  if (s) redirect(target);
  redirect(`/registrieren?next=${encodeURIComponent(target)}`);
}
