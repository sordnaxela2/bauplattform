import { Badge } from "./ui";

const T: Record<string, [string, "neutral" | "brand" | "ok" | "warn" | "bad" | "info"]> = {
  draft: ["Entwurf", "neutral"], published: ["Veröffentlicht", "brand"], bidding_closed: ["Angebotsphase beendet", "info"], award_intended: ["Vergabeabsicht", "info"],
  awarded: ["Vergeben", "ok"], cancelled: ["Aufgehoben", "bad"],
  pending: ["Eingeladen", "neutral"], viewed: ["Angesehen", "info"], accepted: ["Nimmt teil", "brand"], declined: ["Abgelehnt", "bad"], bid_submitted: ["Angebot abgegeben", "ok"], rejected: ["Absage", "bad"],
  submitted: ["Eingereicht", "brand"], withdrawn: ["Zurückgezogen", "neutral"],
  approved: ["Genehmigt", "ok"],
  technically_approved: ["Sachlich geprüft", "info"], commercially_approved: ["Kaufm. geprüft", "info"], payment_released: ["Zahlung freigegeben", "brand"],
  partially_paid: ["Teilbezahlt", "warn"], paid: ["Bezahlt", "ok"], active: ["Laufend", "brand"], completed: ["Abgeschlossen", "ok"],
};
export function StatusBadge({ status }: { status: string }) {
  const [label, tone] = T[status] ?? [status, "neutral"];
  return <Badge tone={tone}>{label}</Badge>;
}

export const SOURCE_LABEL: Record<string, [string, "ok" | "warn" | "info" | "brand" | "neutral"]> = {
  confirmed: ["bestätigt", "ok"], estimated: ["geschätzt", "warn"], extracted: ["aus Dokument", "info"], ai_suggested: ["KI-Vorschlag", "brand"], unknown: ["unbekannt", "neutral"],
};
export function SourceBadge({ source }: { source: string }) {
  const [l, t] = SOURCE_LABEL[source] ?? [source, "neutral"];
  return <Badge tone={t}>{l}</Badge>;
}
