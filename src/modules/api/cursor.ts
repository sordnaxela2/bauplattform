/** Seitenweises Lesen über einen undurchsichtigen Cursor (Zeitstempel + ID, stabil bei gleichen Zeitstempeln). */
export type Cursor = { t: string; id: string };

export function encodeCursor(c: Cursor): string {
  return Buffer.from(JSON.stringify(c)).toString("base64url");
}

export function decodeCursor(s: string | null): Cursor | null {
  if (!s) return null;
  try {
    const c = JSON.parse(Buffer.from(s, "base64url").toString("utf8"));
    if (typeof c?.t !== "string" || typeof c?.id !== "string" || !/^\d{4}-\d{2}-\d{2}[ T][0-9:.+\-Z]{8,25}$/.test(c.t) || !/^[0-9a-f-]{36}$/.test(c.id)) return null;
    return { t: c.t, id: c.id };
  } catch {
    return null;
  }
}

export function parseLimit(s: string | null, def = 50, max = 200): number {
  const n = Number(s ?? def);
  return Number.isInteger(n) && n >= 1 ? Math.min(n, max) : def;
}

/** Datum oder Zeitpunkt (ISO 8601) → Date; reine Datumsangaben bei "bis" als Tagesende. */
export function parseInstant(s: string | null, endOfDay = false): Date | null | "invalid" {
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date(`${s}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`);
  const d = new Date(s);
  return Number.isNaN(d.getTime()) || !/^\d{4}-\d{2}-\d{2}T/.test(s) ? "invalid" : d;
}
