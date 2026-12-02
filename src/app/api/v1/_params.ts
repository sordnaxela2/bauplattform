import { invalid } from "@/lib/errors";
import { decodeCursor, parseInstant, parseLimit } from "@/modules/api/cursor";

export function pageParams(url: URL) {
  const raw = url.searchParams.get("cursor");
  const cursor = decodeCursor(raw);
  if (raw && !cursor) throw invalid("cursor ist ungültig.");
  return { cursor, limit: parseLimit(url.searchParams.get("limit")) };
}

export function instant(url: URL, name: string, endOfDay = false) {
  const v = parseInstant(url.searchParams.get(name), endOfDay);
  if (v === "invalid") throw invalid(`${name} muss ein Datum (YYYY-MM-DD) oder Zeitpunkt (ISO 8601) sein.`);
  return v;
}

export function day(url: URL, name: string) {
  const v = url.searchParams.get(name);
  if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw invalid(`${name} muss ein Datum (YYYY-MM-DD) sein.`);
  return v;
}
