import { sql } from "drizzle-orm";
import type { Tx } from "@/core/db/tx";
import { units } from "@/modules/catalog/schema";
import { SYSTEM_UNITS } from "@/modules/catalog/types";

/** Seeds the system data every environment needs. Must stay idempotent (docs/spec/04-database.md §9). */
export async function seedSystem(tx: Tx): Promise<void> {
  await tx
    .insert(units)
    .values(SYSTEM_UNITS.map((unit) => ({ ...unit, orgId: null })))
    .onConflictDoUpdate({
      target: [units.orgId, units.code],
      set: { name: sql`excluded.name`, allowsDecimal: sql`excluded.allows_decimal` },
    });
}
