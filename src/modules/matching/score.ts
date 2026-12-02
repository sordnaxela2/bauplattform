/**
 * Nachvollziehbares Matching: jede Teilpunktzahl wird mit Begründung ausgegeben.
 * Gewichte (Summe 100): Gewerk 30, Entfernung 20, Auftragsgröße 15, Kapazität 10,
 * Qualifikation/Verifizierung 10, Referenzen 5, Zusammenarbeit 10.
 */
export type MatchContractor = {
  id: string; name: string; tradeIds: string[]; lat: number | null; lng: number | null; serviceRadiusKm: number | null;
  minOrderCents: number | null; maxOrderCents: number | null; availableFrom: string | null;
  verified: boolean; certificationCount: number; referenceCount: number; previousContractsWithClient: number;
};
export type MatchTender = { tradeId: string; parentTradeId: string | null; lat: number | null; lng: number | null; volumeCents: number | null; startDate: string | null };

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371, toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat), dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function scoreContractor(c: MatchContractor, t: MatchTender) {
  const reasons: { label: string; points: number; max: number; note: string }[] = [];
  const tradeExact = c.tradeIds.includes(t.tradeId);
  const tradeParent = !!t.parentTradeId && c.tradeIds.includes(t.parentTradeId);
  reasons.push({ label: "Gewerk", max: 30, points: tradeExact ? 30 : tradeParent ? 18 : 0, note: tradeExact ? "Gewerk im Profil" : tradeParent ? "Übergeordnetes Gewerk" : "Gewerk nicht im Profil" });

  let distKm: number | null = null;
  if (c.lat != null && c.lng != null && t.lat != null && t.lng != null) distKm = haversineKm({ lat: c.lat, lng: c.lng }, { lat: t.lat, lng: t.lng });
  const radius = c.serviceRadiusKm ?? 50;
  let dp = 0, dn = "Entfernung unbekannt";
  if (distKm != null) {
    dn = `${Math.round(distKm)} km (Einsatzradius ${radius} km)`;
    dp = distKm <= radius ? Math.round(20 * (1 - (distKm / radius) * 0.5)) : 0;
  }
  reasons.push({ label: "Entfernung", max: 20, points: dp, note: dn });

  let sp = 8, sn = "Keine Angabe zur Auftragsgröße";
  if (t.volumeCents != null && (c.minOrderCents != null || c.maxOrderCents != null)) {
    const okMin = c.minOrderCents == null || t.volumeCents >= c.minOrderCents;
    const okMax = c.maxOrderCents == null || t.volumeCents <= c.maxOrderCents;
    sp = okMin && okMax ? 15 : 0; sn = okMin && okMax ? "Passt zur bevorzugten Auftragsgröße" : "Außerhalb der bevorzugten Auftragsgröße";
  }
  reasons.push({ label: "Auftragsgröße", max: 15, points: sp, note: sn });

  let cp = 5, cn = "Verfügbarkeit nicht angegeben";
  if (c.availableFrom && t.startDate) { const ok = c.availableFrom <= t.startDate; cp = ok ? 10 : 2; cn = ok ? "Verfügbar zum Baubeginn" : `Verfügbar ab ${c.availableFrom}`; }
  reasons.push({ label: "Kapazität", max: 10, points: cp, note: cn });

  const qp = (c.verified ? 6 : 0) + Math.min(4, c.certificationCount * 2);
  reasons.push({ label: "Qualifikation", max: 10, points: qp, note: `${c.verified ? "Verifiziert" : "Nicht verifiziert"}, ${c.certificationCount} Nachweis(e)` });
  reasons.push({ label: "Referenzen", max: 5, points: Math.min(5, c.referenceCount), note: `${c.referenceCount} Referenzprojekt(e)` });
  reasons.push({ label: "Zusammenarbeit", max: 10, points: Math.min(10, c.previousContractsWithClient * 5), note: c.previousContractsWithClient ? `${c.previousContractsWithClient} frühere(r) Auftrag/Aufträge` : "Noch keine Zusammenarbeit" });

  const eligible = (tradeExact || tradeParent) && (distKm == null || distKm <= radius * 1.25);
  return { contractorId: c.id, name: c.name, score: reasons.reduce((a, r) => a + r.points, 0), eligible, distanceKm: distKm, reasons };
}
