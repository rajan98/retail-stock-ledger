import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { auditLogs } from "@/core/audit/schema";
import { scopeEntryVisibility, scopeOrg, scopeStore } from "@/core/db/scope";
import { settings } from "@/core/settings/schema";

const query = (sql: SQL) => new PgDialect().sqlToQuery(sql);

describe("tenant scope helpers", () => {
  it("filters by organization", () => {
    expect(query(scopeOrg(settings, { orgId: "org-a" }))).toMatchObject({
      sql: '"rsl"."rsl_settings"."org_id" = $1',
      params: ["org-a"],
    });
  });

  it("filters by organization and store, and refuses a missing store", () => {
    const { sql, params } = query(scopeStore(settings, { orgId: "org-a", storeId: "store-1" }));
    expect(sql).toBe('("rsl"."rsl_settings"."org_id" = $1 and "rsl"."rsl_settings"."store_id" = $2)');
    expect(params).toEqual(["org-a", "store-1"]);
    expect(() => scopeStore(settings, { orgId: "org-a", storeId: null })).toThrow("store context");
  });

  it("shows only the view's entry class, or both when consolidated", () => {
    expect(query(scopeEntryVisibility(auditLogs, { entryView: "authorized" })!).params).toEqual(["authorized"]);
    expect(query(scopeEntryVisibility(auditLogs, { entryView: "internal" })!).params).toEqual(["internal"]);
    expect(scopeEntryVisibility(auditLogs, { entryView: "consolidated" })).toBeUndefined();
  });
});
