// pnpm rsl:reconcile-stock <org-slug> <store-code> [--apply]: rebuilds stock balances from the movements and reports
// the differences. Without --apply nothing changes; exit code 2 then means differences were found.
import { parseArgs } from "node:util";
import { config } from "dotenv";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/core/db";
import { logger } from "@/core/logger";
import { organizations, stores } from "@/core/tenancy/schema";
// The module index also exports UI code, which a CLI cannot load.
// eslint-disable-next-line no-restricted-imports
import { reconcileBalances } from "@/modules/inventory/queries/balances";

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2).filter((arg) => arg !== "--"),
    options: { apply: { type: "boolean", default: false } },
    allowPositionals: true,
  });
  const [orgSlug, storeCode, ...rest] = positionals;
  if (!orgSlug || !storeCode || rest.length > 0) {
    throw new Error("Usage: pnpm rsl:reconcile-stock <org-slug> <store-code> [--apply]");
  }
  config({ path: ".env.local", quiet: true });

  const db = getDb();
  const [store] = await db
    .select({ orgId: organizations.id, storeId: stores.id })
    .from(stores)
    .innerJoin(organizations, eq(organizations.id, stores.orgId))
    .where(and(eq(organizations.slug, orgSlug), eq(stores.code, storeCode)));
  if (!store) throw new Error(`No store "${storeCode}" in organization "${orgSlug}"`);

  const mismatches = await reconcileBalances({ db, orgId: store.orgId }, store.storeId, { apply: values.apply });
  for (const mismatch of mismatches) logger.warn("Stock balance differs from the movements", mismatch);
  logger.info(
    mismatches.length === 0
      ? "Stock balances match the movements"
      : `${mismatches.length} balances ${values.apply ? "corrected" : "differ; run again with --apply to correct them"}`,
    { orgSlug, storeCode },
  );
  return mismatches.length > 0 && !values.apply ? 2 : 0;
}

try {
  // The shared database pool stays open otherwise.
  process.exit(await main());
} catch (error) {
  logger.error("Could not reconcile the stock", { error });
  process.exit(1);
}
