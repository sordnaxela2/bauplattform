/** Einfaches In-Memory-Rate-Limit (pro Instanz). Produktion: Redis/Upstash, siehe docs/SECURITY.md. */
const buckets = new Map<string, { count: number; reset: number }>();
export function rateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.reset < now) { buckets.set(key, { count: 1, reset: now + windowMs }); return true; }
  b.count++;
  return b.count <= limit;
}
