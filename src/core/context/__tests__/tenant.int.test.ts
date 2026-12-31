// Tenant resolution (spec 05 §2): anything the user may not see resolves to null (404).
import { beforeAll, describe, expect, it } from "vitest";
import { users } from "@/core/auth/schema";
import { buildRequestContext, listAccessibleStores } from "@/core/context/tenant";
import type { UserContext } from "@/core/context/types";
import { getDb } from "@/core/db";
import { newId } from "@/core/ids";
import { memberships, membershipStores, organizations, stores } from "@/core/tenancy/schema";
import { truncateRsl } from "../../../../tests/integration/test-db";

const ids = {
  owner: newId(),
  cashier: newId(),
  former: newId(),
  outsider: newId(),
  org: newId(),
  other: newId(),
  main: newId(),
  annex: newId(),
  closed: newId(),
  foreign: newId(),
  cashierMembership: newId(),
};

const user = (userId: string): UserContext => ({
  requestId: newId(),
  ip: "127.0.0.1",
  userAgent: null,
  db: getDb(),
  userId,
  userEmail: "x@example.com",
  userName: "X",
  sessionId: newId(),
  platformRole: null,
});
const resolve = (userId: string, orgSlug: string, storeCode: string | null) =>
  buildRequestContext(user(userId), orgSlug, storeCode);

beforeAll(async () => {
  await truncateRsl();
  const db = getDb();
  await db.insert(users).values(
    (["owner", "cashier", "former", "outsider"] as const).map((n) => ({
      id: ids[n],
      name: n,
      email: `${n}@example.com`,
    })),
  );
  await db.insert(organizations).values([
    { id: ids.org, name: "A", slug: "a", status: "active" },
    { id: ids.other, name: "B", slug: "b", status: "active" },
  ]);
  await db.insert(stores).values([
    { id: ids.main, orgId: ids.org, code: "main", name: "Main", docPrefix: "M" },
    { id: ids.annex, orgId: ids.org, code: "annex", name: "Annex", docPrefix: "A" },
    { id: ids.closed, orgId: ids.org, code: "closed", name: "Closed", docPrefix: "C", isActive: false },
    { id: ids.foreign, orgId: ids.other, code: "foreign", name: "Foreign", docPrefix: "F" },
  ]);
  await db.insert(memberships).values([
    { orgId: ids.org, userId: ids.owner, role: "owner", allStores: true },
    { id: ids.cashierMembership, orgId: ids.org, userId: ids.cashier, role: "cashier" },
    { orgId: ids.org, userId: ids.former, role: "admin", allStores: true, status: "disabled" },
    { orgId: ids.other, userId: ids.outsider, role: "owner", allStores: true },
  ]);
  await db.insert(membershipStores).values({ membershipId: ids.cashierMembership, storeId: ids.main });
});

describe("buildRequestContext", () => {
  it("builds org and store contexts for members", async () => {
    expect(await resolve(ids.owner, "a", null)).toMatchObject({ orgId: ids.org, storeId: null, role: "owner" });
    const store = await resolve(ids.owner, "a", "annex");
    expect(store).toMatchObject({ storeId: ids.annex, storeTimezone: "Asia/Kolkata", entryView: "authorized" });
    expect(store?.permissions.has("org.users.manage")).toBe(true);
    expect(store?.entitlements["stores.max"]).toBe(1);
  });

  it("limits a cashier to the assigned store", async () => {
    expect(await resolve(ids.cashier, "a", "main")).toMatchObject({ storeId: ids.main, role: "cashier" });
    expect(await resolve(ids.cashier, "a", "annex")).toBeNull();
    const [org] = await listAccessibleStores(getDb(), ids.cashier);
    expect(org?.stores.map((s) => s.code)).toEqual(["main"]);
  });

  it.each([
    ["unknown organization", ids.owner, "nope", null],
    ["another organization", ids.owner, "b", null],
    ["non-member", ids.outsider, "a", null],
    ["disabled membership", ids.former, "a", null],
    ["unknown store", ids.owner, "a", "nope"],
    ["inactive store", ids.owner, "a", "closed"],
    ["store of another organization", ids.owner, "a", "foreign"],
  ])("returns null for %s", async (_, userId, orgSlug, storeCode) => {
    expect(await resolve(userId, orgSlug, storeCode)).toBeNull();
  });
});
