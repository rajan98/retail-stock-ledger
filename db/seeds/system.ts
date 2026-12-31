import type { Tx } from "@/core/db/tx";

/**
 * Seeds the system data every environment needs. Must stay idempotent (docs/spec/04-database.md §9).
 * Nothing to seed yet: system units arrive with their table in P02.
 */
export async function seedSystem(tx: Tx): Promise<void> {
  void tx;
}
