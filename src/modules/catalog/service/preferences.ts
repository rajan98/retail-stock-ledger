// The preferences page saves through this: catalog may depend on tenancy, not the other way round.
import "server-only";
import type { RequestContext } from "@/core/context";
import { withTransaction } from "@/core/db";
import { updateSettings } from "@/modules/tenancy";
import type { SettingsUpdateInput } from "@/modules/tenancy/validators";
import { reindexCatalog } from "./search-text";

/** Saves settings and, when the alias noise words changed, rebuilds the catalog's search text. */
export async function updatePreferences(ctx: RequestContext, input: SettingsUpdateInput): Promise<void> {
  await withTransaction(ctx, async (tx) => {
    await updateSettings({ ...ctx, db: tx }, input);
    if (input.values.some((v) => v.key === "catalog.alias_noise_words")) await reindexCatalog(tx, ctx);
  });
}
