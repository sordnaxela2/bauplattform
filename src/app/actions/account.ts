"use server";
import { and, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { withActor, str } from "./_util";
import { assertCan } from "@/lib/actor";
import { invalid } from "@/lib/errors";
import { parseEuroToCents } from "@/lib/money";
import { centroidForPostalCode } from "@/db/catalog";
import { audit } from "@/lib/audit";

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
    const c = centroidForPostalCode(plz);
    const minO = str(fd, "minOrder") ? parseEuroToCents(str(fd, "minOrder")) : null;
    const maxO = str(fd, "maxOrder") ? parseEuroToCents(str(fd, "maxOrder")) : null;
    await db.update(schema.organizations).set({
      name: name.slice(0, 200), street: str(fd, "street") || null, postalCode: plz || null, city: str(fd, "city") || null,
      lat: c ? String(c[0]) : null, lng: c ? String(c[1]) : null, description: str(fd, "description").slice(0, 3000) || null, website: str(fd, "website") || null,
      vatId: vatId || null, taxNumber: str(fd, "taxNumber") || null, iban: iban || null, bic: str(fd, "bic") || null,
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

// ------------------------------------------------------------------ KI-Assistenten (MCP-Schlüssel)
export async function createApiTokenAction(name: string) {
  const { createApiToken } = await import("@/modules/apitokens/service");
  return withActor(async (a) => (await createApiToken(a, name)).token);
}
export async function revokeApiTokenAction(id: string) {
  const { revokeApiToken } = await import("@/modules/apitokens/service");
  return withActor(async (a) => revokeApiToken(a, id), "Schlüssel widerrufen.");
}
