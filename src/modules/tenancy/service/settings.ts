import "server-only";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { recordAudit } from "@/core/audit";
import { withTransaction } from "@/core/db";
import { scopeOrg } from "@/core/db/scope";
import { setSetting, SETTINGS } from "@/core/settings";
import { settings } from "@/core/settings/schema";
import { assertCan, type TenancyActor } from "../access";
import type { SettingsUpdateInput } from "../validators";
import { assertStoresInOrg } from "./shared";

/** Saves or clears settings at organization level (`storeId` null) or for one store. */
export async function updateSettings(actor: TenancyActor, input: SettingsUpdateInput): Promise<void> {
  assertCan(actor, "org.settings.manage");
  const { storeId, values } = input;
  await withTransaction(actor, async (tx) => {
    if (storeId) await assertStoresInOrg(tx, actor.orgId, [storeId]);
    const keys = values.map((v) => v.key);
    const rows = await tx
      .select({ key: settings.key, value: settings.value })
      .from(settings)
      .where(
        and(
          scopeOrg(settings, actor),
          storeId ? eq(settings.storeId, storeId) : isNull(settings.storeId),
          inArray(settings.key, keys),
        ),
      );
    const target = { db: tx, orgId: actor.orgId, storeId };
    for (const { key, value } of values) {
      // `never`: the schema already checked the value against this key; setSetting parses it again.
      await setSetting(target, key, (value ?? undefined) as never, actor.userId);
    }
    const labels = keys.map((k) => SETTINGS[k].label).join(", ");
    await recordAudit(tx, actor, {
      action: "settings.update",
      entityType: "settings",
      entityId: storeId ?? actor.orgId,
      orgId: actor.orgId,
      storeId,
      summary: `Updated ${storeId ? "store" : "organization"} settings: ${labels}`,
      before: Object.fromEntries(keys.map((k) => [k, rows.find((r) => r.key === k)?.value ?? null])),
      after: Object.fromEntries(values.map((v) => [v.key, v.value ?? null])),
    });
  });
}
