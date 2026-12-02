"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";

type T = { id: string; key: string; name: string; keywords: string[]; parentId: string | null };

/** Einstieg wie bei Consumer-Apps: Freitext → passende Gewerke/Leistungen. */
export function TradeSearch({ trades, target = "/auftrag-erstellen" }: { trades: T[]; target?: string }) {
  const [q, setQ] = useState("");
  const router = useRouter();
  const hits = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s.length < 2) return [];
    return trades.filter((t) => t.name.toLowerCase().includes(s) || t.keywords.some((k) => k.toLowerCase().includes(s))).slice(0, 7);
  }, [q, trades]);
  return (
    <div className="relative">
      <div className="flex items-center gap-2 rounded-lg border border-border bg-surface px-4 shadow-card transition-[border-color,box-shadow] focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/10">
        <Search className="h-4 w-4 text-ink-3" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Was möchten Sie umsetzen? z. B. Trockenbauwände, Elektrik, Fassade"
          className="h-14 w-full bg-transparent text-[15px] outline-none placeholder:text-ink-3" aria-label="Leistung suchen"
          onKeyDown={(e) => { if (e.key === "Enter") router.push(hits[0] ? `${target}?gewerk=${hits[0].key}` : `${target}?modus=ai&text=${encodeURIComponent(q)}`); }} />
      </div>
      {q.trim().length >= 2 && (
        <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded-lg border border-border bg-surface shadow-pop">
          {hits.map((t) => <li key={t.id}><button type="button" onClick={() => router.push(`${target}?gewerk=${t.key}`)} className="block w-full px-4 py-2.5 text-left text-sm hover:bg-subtle">{t.name}</button></li>)}
          <li className="border-t border-border"><button type="button" onClick={() => router.push(`${target}?modus=ai&text=${encodeURIComponent(q)}`)} className="block w-full px-4 py-2.5 text-left text-sm text-brand hover:bg-subtle">„{q}“ beschreiben und Gewerke vorschlagen lassen</button></li>
        </ul>
      )}
    </div>
  );
}
