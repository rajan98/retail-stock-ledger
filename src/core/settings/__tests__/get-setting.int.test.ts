// Resolution order of spec 05 §5: store value → organization value → registry default.
import { beforeAll, describe, expect, it } from "vitest";
import { users } from "@/core/auth/schema";
import { getDb } from "@/core/db";
import { newId } from "@/core/ids";
import { settings } from "@/core/settings/schema";
import { getSetting, setSetting } from "@/core/settings/service";
import { organizations, stores } from "@/core/tenancy/schema";
import { truncateRsl } from "../../../../tests/integration/test-db";

const userId = newId();
const [orgId, otherOrgId, storeId, secondStoreId] = [newId(), newId(), newId(), newId()];
const at = (store: string | null, org = orgId) => ({ db: getDb(), orgId: org, storeId: store });

beforeAll(async () => {
  await truncateRsl();
  const db = getDb();
  await db.insert(users).values({ id: userId, name: "U", email: "u@example.com" });
  await db.insert(organizations).values([
    { id: orgId, name: "A", slug: "a" },
    { id: otherOrgId, name: "B", slug: "b" },
  ]);
  await db.insert(stores).values([
    { id: storeId, orgId, code: "one", name: "One", docPrefix: "O" },
    { id: secondStoreId, orgId, code: "two", name: "Two", docPrefix: "T" },
  ]);
});

describe("getSetting", () => {
  it("falls back from store to organization to default, in either insertion order", async () => {
    const key = "inventory.negative_stock_policy";
    expect(await getSetting(at(storeId), key)).toBe("warn");
    // Store row first.
    await setSetting(at(storeId), key, "block", userId);
    await setSetting(at(null), key, "allow", userId);
    expect(await getSetting(at(storeId), key)).toBe("block");
    expect(await getSetting(at(secondStoreId), key)).toBe("allow");
    expect(await getSetting(at(null), key)).toBe("allow");
    // Organization row first.
    await setSetting(at(null), "sales.round_off", "none", userId);
    await setSetting(at(storeId), "sales.round_off", "nearest_rupee", userId);
    expect(await getSetting(at(storeId), "sales.round_off")).toBe("nearest_rupee");
    // Clearing the store value inherits again; other organizations are unaffected.
    await setSetting(at(storeId), key, undefined, userId);
    expect(await getSetting(at(storeId), key)).toBe("allow");
    expect(await getSetting(at(null, otherOrgId), key)).toBe("warn");
  });

  it("reads organization settings from the organization only", async () => {
    await setSetting(at(null), "documents.max_backdate_days", 30, userId);
    await getDb().insert(settings).values({ orgId, storeId, key: "documents.max_backdate_days", value: 99 });
    expect(await getSetting(at(storeId), "documents.max_backdate_days")).toBe(30);
    await expect(setSetting(at(storeId), "documents.max_backdate_days", 1, userId)).rejects.toMatchObject({
      code: "VALIDATION",
    });
  });

  it("never inherits the store profile keys", async () => {
    await getDb().insert(settings).values({ orgId, storeId: null, key: "store.profile", value: "paint" });
    expect(await getSetting(at(storeId), "store.profile")).toBe("general");
    expect(await getSetting(at(null), "store.profile")).toBe("general");
    await expect(setSetting(at(null), "store.profile", "paint", userId)).rejects.toMatchObject({ code: "VALIDATION" });
    await setSetting(at(storeId), "store.profile", "hardware", userId);
    expect(await getSetting(at(storeId), "store.profile")).toBe("hardware");
    expect(await getSetting(at(secondStoreId), "store.profile")).toBe("general");
  });

  it("ignores stored values that no longer validate", async () => {
    await setSetting(at(null), "sales.thermal_width_mm", 58, userId);
    await getDb().insert(settings).values({ orgId, storeId, key: "sales.thermal_width_mm", value: "wide" });
    expect(await getSetting(at(storeId), "sales.thermal_width_mm")).toBe(58);
  });
});
