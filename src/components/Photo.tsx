import fs from "node:fs";
import path from "node:path";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Foto aus public/bilder/<name>.webp. Fehlt die Datei, wird `fallback` gezeigt
 * (z. B. eine eigene Illustration), damit die Seite nie ein kaputtes Bild hat.
 */
export function Photo({ name, alt, className, fallback, priority }: { name: string; alt: string; className?: string; fallback?: ReactNode; priority?: boolean }) {
  const file = path.join(process.cwd(), "public", "bilder", `${name}.webp`);
  if (!fs.existsSync(file)) return fallback ? <>{fallback}</> : <div className={cn("bg-subtle", className)} aria-hidden />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/bilder/${name}.webp`} alt={alt} className={cn("object-cover", className)} loading={priority ? "eager" : "lazy"} decoding="async" />;
}
