import { getTableConfig, PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import {
  bizDate,
  DOC_STATUSES,
  docColumns,
  enumCheck,
  factor,
  id,
  money,
  pct,
  qty,
  rate,
  stdColumns,
  ts,
  versionColumn,
} from "../columns";
import { rsl } from "../rsl-schema";

const sample = rsl.table(
  "rsl_samples",
  {
    id: id(),
    amount: money("amount"),
    unitRate: rate("unit_rate"),
    quantity: qty("quantity"),
    gstRate: pct("gst_rate"),
    conversion: factor("conversion"),
    onDate: bizDate("on_date"),
    seenAt: ts("seen_at"),
    version: versionColumn(),
    ...docColumns(),
    ...stdColumns(),
  },
  (t) => [enumCheck("rsl_ck_samples_status", t.status, DOC_STATUSES)],
);

const config = getTableConfig(sample);
const sqlTypes = Object.fromEntries(config.columns.map((c) => [c.name, c.getSQLType()]));

describe("column helpers", () => {
  it("map to the SQL types of the spec", () => {
    expect(sqlTypes).toMatchObject({
      id: "uuid",
      amount: "numeric(14, 2)",
      unit_rate: "numeric(18, 6)",
      quantity: "numeric(14, 3)",
      gst_rate: "numeric(5, 2)",
      conversion: "numeric(14, 6)",
      on_date: "date",
      seen_at: "timestamp with time zone",
      version: "integer",
      status: "text",
      doc_number: "text",
      posted_at: "timestamp with time zone",
      posted_by: "uuid",
      cancelled_at: "timestamp with time zone",
      cancelled_by: "uuid",
      cancel_reason: "text",
      created_at: "timestamp with time zone",
      updated_at: "timestamp with time zone",
      created_by: "uuid",
      updated_by: "uuid",
    });
  });

  it("generates a uuid v7 primary key in the app", () => {
    const idColumn = config.columns.find((c) => c.name === "id");
    expect(idColumn?.primary).toBe(true);
    expect(idColumn?.defaultFn?.()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-/);
  });

  it("builds an enum CHECK with inlined literals", () => {
    const [constraint] = config.checks;
    expect(constraint?.name).toBe("rsl_ck_samples_status");
    const query = new PgDialect().sqlToQuery(constraint!.value);
    expect(query.sql).toBe(`"rsl"."rsl_samples"."status" in ('draft', 'posted', 'cancelled')`);
    expect(query.params).toEqual([]);
  });
});
