import "server-only";
import { and, eq, isNull, or } from "drizzle-orm";
import type { Db, Tx } from "@/core/db";
import { AppError } from "@/core/errors";
import { SETTINGS, type SettingKey, type SettingValue } from "./registry";
import { settings } from "./schema";

export type SettingTarget = { db: Db | Tx; orgId: string; storeId: string | null };

/** Effective value: store, then organization, then the registry default. Invalid stored values are ignored. */
export async function getSetting<K extends SettingKey>(target: SettingTarget, key: K): Promise<SettingValue<K>> {
  const definition = SETTINGS[key];
  const storeId = definition.scope === "store" ? target.storeId : null;
  const levels = [
    ...(storeId ? [eq(settings.storeId, storeId)] : []),
    ...(definition.inherit ? [isNull(settings.storeId)] : []),
  ];
  if (levels.length === 0) return definition.default as SettingValue<K>;
  const rows = await target.db
    .select({ storeId: settings.storeId, value: settings.value })
    .from(settings)
    .where(and(eq(settings.orgId, target.orgId), eq(settings.key, key), or(...levels)));
  // Store row first.
  for (const row of rows.sort((a, b) => Number(!a.storeId) - Number(!b.storeId))) {
    const parsed = definition.schema.safeParse(row.value);
    if (parsed.success) return parsed.data as SettingValue<K>;
  }
  return definition.default as SettingValue<K>;
}

/** Stores or (with `value` undefined) clears one value at store level, or organization level if `storeId` is null. */
export async function setSetting<K extends SettingKey>(
  target: SettingTarget,
  key: K,
  value: SettingValue<K> | undefined,
  actorUserId: string,
): Promise<void> {
  const definition = SETTINGS[key];
  if (target.storeId && definition.scope === "org") throw new AppError("VALIDATION", `${key} is organization-wide`);
  if (!target.storeId && !definition.inherit) throw new AppError("VALIDATION", `${key} is set per store`);
  const where = and(
    eq(settings.orgId, target.orgId),
    target.storeId ? eq(settings.storeId, target.storeId) : isNull(settings.storeId),
    eq(settings.key, key),
  );
  if (value === undefined) {
    await target.db.delete(settings).where(where);
    return;
  }
  const parsed = definition.schema.parse(value);
  await target.db
    .insert(settings)
    .values({ orgId: target.orgId, storeId: target.storeId, key, value: parsed, updatedBy: actorUserId })
    .onConflictDoUpdate({
      target: [settings.orgId, settings.storeId, settings.key],
      set: { value: parsed, updatedBy: actorUserId },
    });
}
