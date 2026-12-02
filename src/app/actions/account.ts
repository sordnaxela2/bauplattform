"use server";
import { and, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { withActor, str } from "./_util";
import { assertCan } from "@/lib/actor";
import { invalid } from "@/lib/errors";
import { parseEuroToCents } from "@/lib/money";
import { centroidForPostalCode } from "@/db/catalog";
import { audit } from "@/lib/audit";
import { CERT_KINDS } from "@/lib/labels";

export async function updateProfileAction(fd: FormData) {
  return withActor(async (a) => {
    assertCan(a, "org.manage");
    const name = str(fd, "name");
    if (name.length < 2) throw invalid("Firmenname fehlt.");
    const plz = str(fd, "postalCode");
    if (plz && !/^\d{5}$/.test(plz)) throw invalid("PLZ muss fünfstellig sein.");
    const iban = str(fd, "iban").replace(/\s/g, "").toUpperCase();
    if (iban && !/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) throw invalid("IBAN-Format ungültig.");
    const vatId = str(fd, "vatId").replace(/\s/g, "").toUpperCase();
    if (vatId && !/^DE\d{9}$/.test(vatId) && !/^[A-Z]{2}[A-Z0-9]{2,12}$/.test(vatId)) throw invalid("USt-IdNr. ungültig (z. B. DE123456789).");
    const email = str(fd, "email").toLowerCase();
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw invalid("E-Mail-Adresse ungültig.");
    const c = centroidForPostalCode(plz);
    const minO = str(fd, "minOrder") ? parseEuroToCents(str(fd, "minOrder")) : null;
    const maxO = str(fd, "maxOrder") ? parseEuroToCents(str(fd, "maxOrder")) : null;
    await db.update(schema.organizations).set({
      name: name.slice(0, 200), street: str(fd, "street") || null, postalCode: plz || null, city: str(fd, "city") || null,
      lat: c ? String(c[0]) : null, lng: c ? String(c[1]) : null, description: str(fd, "description").slice(0, 3000) || null, website: str(fd, "website") || null,
      vatId: vatId || null, taxNumber: str(fd, "taxNumber") || null, iban: iban || null, bic: str(fd, "bic") || null,
      email: email || null, phone: str(fd, "phone").slice(0, 40) || null,
      employeeCount: str(fd, "employees") ? Number(str(fd, "employees")) || null : null,
      serviceRadiusKm: str(fd, "radius") ? Number(str(fd, "radius")) || null : null, minOrderCents: minO, maxOrderCents: maxO,
      capacityNote: str(fd, "capacity") || null, availableFrom: str(fd, "availableFrom") || null,
    }).where(eq(schema.organizations.id, a.orgId));
    const tradeIds = fd.getAll("trade").map(String);
    if (fd.get("tradesSubmitted")) {
      const valid = new Set((await db.select({ id: schema.trades.id }).from(schema.trades)).map((t) => t.id));
      await db.delete(schema.organizationTrades).where(eq(schema.organizationTrades.organizationId, a.orgId));
      const rows = tradeIds.filter((t) => valid.has(t)).map((tradeId) => ({ organizationId: a.orgId, tradeId }));
      if (rows.length) await db.insert(schema.organizationTrades).values(rows);
    }
    await audit(db, { orgId: a.orgId, userId: a.userId, action: "org.profile_updated", entity: "organization", entityId: a.orgId });
  }, "Profil gespeichert.");
}

export async function markAllReadAction() {
  return withActor(async (a) => {
    await db.update(schema.notifications).set({ readAt: new Date() }).where(and(eq(schema.notifications.organizationId, a.orgId), isNull(schema.notifications.readAt)));
  });
}

/** Nachweise für Auftraggeber: Freistellungsbescheinigung § 48b EStG, Bescheinigung USt 1 TG (§ 13b UStG). */
export async function addCertificationAction(fd: FormData) {
  return withActor(async (a) => {
    assertCan(a, "org.manage");
    const kind = str(fd, "kind");
    if (!(CERT_KINDS as readonly string[]).includes(kind)) throw invalid("Ungültige Nachweisart.");
    const validUntil = str(fd, "validUntil");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(validUntil)) throw invalid("Bitte das Ablaufdatum angeben.");
    const [c] = await db.insert(schema.certifications).values({ organizationId: a.orgId, kind, title: str(fd, "title").slice(0, 200) || kind, validUntil, verified: false }).returning();
    await audit(db, { orgId: a.orgId, userId: a.userId, action: "org.certification_added", entity: "certification", entityId: c.id, data: { kind, validUntil } });
  }, "Nachweis gespeichert.");
}
export async function deleteCertificationAction(id: string) {
  return withActor(async (a) => {
    assertCan(a, "org.manage");
    await db.delete(schema.certifications).where(and(eq(schema.certifications.id, id), eq(schema.certifications.organizationId, a.orgId)));
    await audit(db, { orgId: a.orgId, userId: a.userId, action: "org.certification_deleted", entity: "certification", entityId: id });
  });
}
