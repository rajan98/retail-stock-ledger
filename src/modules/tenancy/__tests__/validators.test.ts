import { describe, expect, it } from "vitest";
import { ORG_PAGE_SEGMENTS } from "@/core/tenancy/types";
import {
  memberCreateSchema,
  organizationCreateSchema,
  settingsUpdateSchema,
  slugFromName,
  stateWithoutGstin,
  storeCreateSchema,
} from "../validators";

const store = { code: "main", name: "Main", gstRegistrationType: "unregistered", docPrefix: "mn" } as const;
const org = {
  name: "Purnima Enterprise",
  status: "active",
  owner: { name: "Owner", email: "owner@example.com", password: "correct-horse-battery" },
} as const;
const fields = (result: { error?: { issues: { path: PropertyKey[] }[] } }) =>
  result.error?.issues.map((i) => i.path.join(".")) ?? [];

describe("reserved URL segments", () => {
  it.each([...ORG_PAGE_SEGMENTS, "settings", "overview", "new"])("rejects the store code %s", (code) => {
    expect(fields(storeCreateSchema.safeParse({ ...store, code }))).toContain("code");
  });

  it.each(["no-access", "NO-ACCESS", "new"])("rejects the organization slug %s", (slug) => {
    expect(fields(organizationCreateSchema.safeParse({ ...org, slug }))).toContain("slug");
  });

  it("accepts ordinary values and derives slugs", () => {
    expect(storeCreateSchema.parse(store)).toMatchObject({ code: "main", docPrefix: "MN", timezone: "Asia/Kolkata" });
    expect(organizationCreateSchema.parse({ ...org, slug: "" }).slug).toBeUndefined();
    expect(slugFromName("  Purnima & Sons (Électric) ")).toBe("purnima-sons-electric");
    expect(slugFromName("पूर्णिमा")).toBe("org");
  });
});

describe("store GST rules", () => {
  const regular = { ...store, gstRegistrationType: "regular" };

  it("requires a GSTIN unless unregistered and takes the state from it", () => {
    expect(fields(storeCreateSchema.safeParse(regular))).toEqual(["gstin"]);
    expect(storeCreateSchema.parse({ ...regular, gstin: "27abcde1234f1z5" })).toMatchObject({
      gstin: "27ABCDE1234F1Z5",
      stateCode: "27",
    });
  });

  it("rejects malformed GSTINs, a mismatching state and unknown time zones", () => {
    expect(fields(storeCreateSchema.safeParse({ ...regular, gstin: "27ABCDE1234F1X5" }))).toEqual(["gstin"]);
    const mismatch = storeCreateSchema.safeParse({ ...regular, gstin: "27ABCDE1234F1Z5", stateCode: "29" });
    expect(fields(mismatch)).toEqual(["stateCode"]);
    expect(fields(storeCreateSchema.safeParse({ ...store, timezone: "Mars/Base" }))).toEqual(["timezone"]);
  });

  it("drops the GSTIN of an unregistered store but keeps its state", () => {
    expect(storeCreateSchema.parse({ ...store, gstin: "27ABCDE1234F1Z5", stateCode: "29" })).toMatchObject({
      gstin: null,
      stateCode: "29",
    });
    expect(storeCreateSchema.parse(store).stateCode).toBeNull();
  });

  it("clears only a state that contradicts the dropped GSTIN", () => {
    expect(stateWithoutGstin("27ABCDE1234F1Z5", "27")).toBe("27");
    expect(stateWithoutGstin("27ABCDE1234F1Z5", "29")).toBe("");
    expect(stateWithoutGstin("", "29")).toBe("29");
    expect(stateWithoutGstin("2", "29")).toBe("29");
    expect(stateWithoutGstin(undefined, undefined)).toBe("");
  });
});

describe("member and organization inputs", () => {
  const member = { name: "Ravi", email: " Ravi@Example.com ", allStores: false, role: "cashier" };
  const storeId = "01900000-0000-7000-8000-000000000001";

  it("limits cashiers to chosen stores and checks new passwords", () => {
    expect(fields(memberCreateSchema.safeParse(member))).toEqual(["storeIds"]);
    expect(fields(memberCreateSchema.safeParse({ ...member, allStores: true, storeIds: [storeId] }))).toEqual([
      "storeIds",
    ]);
    expect(fields(memberCreateSchema.safeParse({ ...member, storeIds: [storeId], password: "short" }))).toContain(
      "password",
    );
    expect(memberCreateSchema.parse({ ...member, storeIds: [storeId, storeId], password: "" })).toMatchObject({
      email: "ravi@example.com",
      password: undefined,
      storeIds: [storeId],
    });
  });

  it("turns entitlement lists into records and requires a trial end date", () => {
    const parsed = organizationCreateSchema.parse({
      ...org,
      entitlements: [
        { key: "stores.max", value: "2" },
        { key: "ledger.internal", value: true },
      ],
    });
    expect(parsed.entitlements).toEqual({ "stores.max": 2, "ledger.internal": true });
    expect(parsed.firstStore).toBeNull();
    expect(
      fields(organizationCreateSchema.safeParse({ ...org, entitlements: [{ key: "users.max", value: 0 }] })),
    ).toEqual(["entitlements.0.value"]);
    expect(fields(organizationCreateSchema.safeParse({ ...org, status: "trial" }))).toEqual(["trialEndsAt"]);
    expect(organizationCreateSchema.parse({ ...org, status: "trial", trialEndsAt: "2027-01-31" }).trialEndsAt).toEqual(
      new Date("2027-01-31T18:29:59.000Z"),
    );
  });

  it("validates setting keys, levels and values", () => {
    const at = (storeIdOrNull: string | null, key: string, value: unknown) =>
      settingsUpdateSchema.safeParse({ storeId: storeIdOrNull, values: [{ key, value }] });
    expect(at(null, "sales.round_off", "none").success).toBe(true);
    expect(at(storeId, "sales.round_off", null).success).toBe(true);
    expect(at(null, "nope", 1).success).toBe(false);
    expect(fields(at(null, "sales.round_off", "up"))).toEqual(["values.0.value"]);
    expect(at(storeId, "documents.max_backdate_days", 1).success).toBe(false);
    expect(at(null, "store.profile", "paint").success).toBe(false);
  });
});
