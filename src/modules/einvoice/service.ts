import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { formatEUR } from "@/lib/money";
import { loadInvoiceDetail } from "@/modules/invoices/service";
import { buildXRechnung, missingFields, periodLines, type XrInvoice, type XrParty } from "./xrechnung";

async function contactName(orgId: string) {
  const [m] = await db.select({ name: schema.users.name }).from(schema.organizationMembers)
    .innerJoin(schema.users, eq(schema.users.id, schema.organizationMembers.userId))
    .where(and(eq(schema.organizationMembers.organizationId, orgId), eq(schema.organizationMembers.role, "owner"))).orderBy(asc(schema.organizationMembers.createdAt)).limit(1);
  return m?.name ?? null;
}

type Org = typeof schema.organizations.$inferSelect;
const toParty = (o: Org, contact: string | null): XrParty => ({ name: o.name, street: o.street, postalCode: o.postalCode, city: o.city, vatId: o.vatId, taxNumber: o.taxNumber, email: o.email, phone: o.phone, contactName: contact });

/** Baut die XRechnung zu einer eingereichten Rechnung. Zugriffsprüfung erfolgt im Aufrufer. */
export async function xrechnungForInvoice(invoiceId: string) {
  const d = await loadInvoiceDetail(invoiceId);
  const inv = d.invoice;
  if (inv.status === "draft" || !inv.number || !inv.issueDate) return { ok: false as const, missing: ["Die Rechnung ist noch ein Entwurf (erst nach Einreichung exportierbar)."], invoice: inv };
  const project = d.contract ? await db.query.projects.findFirst({ where: eq(schema.projects.id, d.contract.projectId) }) : null;
  const ext = (inv.externalRecipient ?? null) as { name?: string; street?: string; postalCode?: string; city?: string; email?: string; vatId?: string } | null;
  const buyer: XrParty = d.recipient ? toParty(d.recipient, null) : { name: ext?.name ?? "Rechnungsempfänger", street: ext?.street ?? null, postalCode: ext?.postalCode ?? null, city: ext?.city ?? null, vatId: ext?.vatId ?? null, taxNumber: null, email: ext?.email ?? null };
  const preceding = inv.correctsInvoiceId ? await db.query.invoices.findFirst({ where: eq(schema.invoices.id, inv.correctsInvoiceId) }) : null;
  const steps = ((inv.calculation as { steps?: { label: string; cents: number }[] } | null)?.steps) ?? [];

  const notes: string[] = [];
  if (inv.type === "progress" || inv.type === "partial") notes.push(`${inv.sequenceNo}. Abschlagsrechnung (kumulative Abrechnung). Die Positionen enthalten die in diesem Zeitraum abgerechneten Mengen.`);
  if (inv.type === "final") notes.push("Schlussrechnung.");
  if (steps.length) notes.push(`Herleitung: ${steps.map((s) => `${s.label}: ${formatEUR(s.cents)}`).join("; ")}.`);
  if (inv.reverseCharge13b) notes.push("Steuerschuldnerschaft des Leistungsempfängers (§ 13b Abs. 2 Nr. 4 i. V. m. Abs. 5 UStG).");
  if (d.recipient?.clientType === "privat" || (!d.recipient && !ext?.vatId)) notes.push("Der Leistungsempfänger ist verpflichtet, diese Rechnung zwei Jahre aufzubewahren (§ 14b Abs. 1 Satz 5 UStG).");
  if (inv.type === "cancellation") notes.push(`Stornorechnung zu ${preceding?.number ?? "Vorrechnung"}. ${(inv.calculation as { reason?: string } | null)?.reason ?? ""}`.trim());
  if (project) notes.push(`Bauvorhaben: ${project.name}, ${project.street ?? ""} ${project.postalCode} ${project.city}`.replace(/\s+/g, " "));

  const lines = inv.type === "cancellation" && preceding
    ? periodLines(await db.select().from(schema.invoiceItems).where(eq(schema.invoiceItems.invoiceId, preceding.id)).orderBy(asc(schema.invoiceItems.sortOrder))).map((l) => ({ ...l, quantity: `-${l.quantity}`.replace("--", ""), netCents: -l.netCents }))
    : periodLines(d.items);
  const terms = d.contract ? `Zahlbar innerhalb von ${d.contract.paymentTermsDays} Tagen${d.contract.cashDiscountBp && d.contract.cashDiscountDays ? `, bei Zahlung innerhalb von ${d.contract.cashDiscountDays} Tagen ${d.contract.cashDiscountBp / 100} % Skonto` : ""}.` : "Zahlbar ohne Abzug.";

  const xr: XrInvoice = {
    number: inv.number, typeCode: inv.type === "final" ? "380" : inv.type === "cancellation" || inv.type === "correction" ? "384" : "326",
    issueDate: inv.issueDate, dueDate: inv.dueDate, periodStart: inv.servicePeriodStart, periodEnd: inv.servicePeriodEnd ?? inv.issueDate,
    buyerReference: d.contract?.number ?? project?.name ?? inv.number, contractNumber: d.contract?.number ?? null,
    projectId: project ? project.id.slice(0, 8).toUpperCase() : null, projectName: project?.name ?? null,
    precedingInvoice: preceding?.number ? { number: preceding.number, issueDate: preceding.issueDate } : null,
    seller: toParty(d.issuer, await contactName(d.issuer.id)), buyer, iban: d.issuer.iban, bic: d.issuer.bic, accountName: d.issuer.name,
    lines, netCents: inv.periodNetCents, vatBp: inv.vatBp, vatCents: inv.vatCents, reverseCharge: inv.reverseCharge13b, notes, paymentTerms: terms,
  };
  const missing = missingFields(xr);
  if (missing.length) return { ok: false as const, missing, invoice: inv };
  return { ok: true as const, xml: buildXRechnung(xr), fileName: `XRechnung_${inv.number}.xml`, invoice: inv };
}
