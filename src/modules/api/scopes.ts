/** Reine Hilfen zu API-Schlüsseln (ohne Datenbank, testbar). */
import { sha256 } from "@/lib/hash";

export const API_SCOPES = {
  "read:projects": "Projekte lesen",
  "read:tenders": "Ausschreibungen lesen",
  "read:bids": "Angebote lesen",
  "read:invoices": "Rechnungen lesen (inkl. XRechnung)",
} as const;
export type ApiScope = keyof typeof API_SCOPES;
export const isApiScope = (s: string): s is ApiScope => s in API_SCOPES;

export const API_KEY_PREFIX = "bpk_";
export const hashApiKey = (key: string) => sha256(`api-key:${key}`);
export const looksLikeApiKey = (s: string) => /^bpk_[A-Za-z0-9_-]{32}$/.test(s);
