/**
 * Erzeugt XRechnungen für alle eingereichten Rechnungen (Prüfzwecke, z. B. KoSIT-Validator).
 * Aufruf: npx tsx --env-file=.env scripts/export-xrechnung.ts <zielordner>
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ne } from "drizzle-orm";
import { db, pg, schema } from "../src/db";
import { exportXRechnung } from "../src/modules/exports/service";

const out = process.argv[2] ?? "./xrechnung-out";
mkdirSync(out, { recursive: true });
const rows = await db.select().from(schema.invoices).where(ne(schema.invoices.status, "draft"));
let ok = 0;
for (const r of rows) {
  try {
    const { fileName, xml } = await exportXRechnung({ userId: "00000000-0000-0000-0000-000000000000", orgId: r.issuerOrgId, role: "owner" }, r.id);
    writeFileSync(join(out, `${r.issuerOrgId.slice(0, 8)}_${fileName}`), xml);
    ok++;
  } catch (e) {
    console.error(r.number, (e as Error).message);
  }
}
console.log(`${ok}/${rows.length} XRechnungen geschrieben nach ${out}`);
await pg.end();
