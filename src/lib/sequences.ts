import { sql } from "drizzle-orm";
import type { Tx } from "@/db";

/** Atomar nächste Nummer eines Nummernkreises (lückenlos innerhalb der Transaktion). */
export async function nextNumber(tx: Tx, orgId: string, key: string): Promise<number> {
  const rows = await tx.execute<{ last_value: number }>(sql`
    insert into number_sequences (organization_id, key, last_value) values (${orgId}, ${key}, 1)
    on conflict (organization_id, key) do update set last_value = number_sequences.last_value + 1
    returning last_value`);
  return Number((rows as unknown as { last_value: number }[])[0].last_value);
}
