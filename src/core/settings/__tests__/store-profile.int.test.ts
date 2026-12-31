// Store profiles are per store (spec 11 §4): one store's choice never reaches another store or the organization.
import { beforeAll, describe, expect, it } from "vitest";
import { users } from "@/core/auth/schema";
import { getDb } from "@/core/db";
import { organizations, stores } from "@/core/tenancy/schema";
import { truncateRsl } from "../../../../tests/integration/test-db";
import { getSetting, setSetting } from "../service";

let orgId: string;
let userId: string;
let first: string;
let second: string;

const target = (storeId: string | null) => ({ db: getDb(), orgId, storeId });
const read = async (storeId: string) => ({
  profile: await getSetting(target(storeId), "store.profile"),
  overrides: await getSetting(target(storeId), "store.profile_overrides"),
});

beforeAll(async () => {
  await truncateRsl();
  const db = getDb();
  const [user] = await db
    .insert(users)
    .values({ name: "Owner", email: "profiles@example.com" })
    .returning({ id: users.id });
  const [org] = await db
    .insert(organizations)
    .values({ name: "Profiles", slug: "profiles" })
    .returning({ id: organizations.id });
  userId = user!.id;
  orgId = org!.id;
  const rows = await db
    .insert(stores)
    .values([
      { orgId, code: "one", name: "One", docPrefix: "ONE" },
      { orgId, code: "two", name: "Two", docPrefix: "TWO" },
    ])
    .returning({ id: stores.id });
  [first, second] = rows.map((r) => r.id) as [string, string];
});

describe("store profile settings", () => {
  it("changes and resets one store without touching another", async () => {
    const defaults = { profile: "general", overrides: {} };
    const overrides = { columns: { hsn: true }, fieldLabels: { brand: "Make" } };
    await setSetting(target(first), "store.profile", "paint", userId);
    await setSetting(target(first), "store.profile_overrides", overrides, userId);
    expect(await read(first)).toEqual({ profile: "paint", overrides });
    expect(await read(second)).toEqual(defaults);

    await setSetting(target(second), "store.profile", "electronics", userId);
    // Changing the preset keeps the explicit overrides.
    await setSetting(target(first), "store.profile", "hardware", userId);
    expect(await read(first)).toEqual({ profile: "hardware", overrides });

    // Reset clears the overrides of that store only.
    await setSetting(target(first), "store.profile_overrides", undefined, userId);
    expect(await read(first)).toEqual({ profile: "hardware", overrides: {} });
    expect(await read(second)).toEqual({ profile: "electronics", overrides: {} });
  });

  it("cannot be set for the whole organization or with unknown keys", async () => {
    await expect(setSetting(target(null), "store.profile", "paint", userId)).rejects.toThrow();
    const unknown = { permissions: ["cost.view"] } as never;
    await expect(setSetting(target(first), "store.profile_overrides", unknown, userId)).rejects.toThrow();
  });
});
