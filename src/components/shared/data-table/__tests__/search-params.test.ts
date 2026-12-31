import { describe, expect, it } from "vitest";
import { nextSort, parseSort, parseTableParams, serializeSort } from "../search-params";

describe("table search params", () => {
  it("round-trips the sort key", () => {
    expect(parseSort("-name")).toEqual({ id: "name", desc: true });
    expect(serializeSort(parseSort("-name"))).toBe("-name");
    expect(parseSort("-")).toBeNull();
  });

  it("cycles ascending, descending, default", () => {
    const asc = nextSort(null, "name");
    const desc = nextSort(asc, "name");
    expect([asc, desc, nextSort(desc, "name")]).toEqual([
      { id: "name", desc: false },
      { id: "name", desc: true },
      null,
    ]);
    expect(nextSort(desc, "city")).toEqual({ id: "city", desc: false });
  });

  it("accepts only known sort ids and filter keys", () => {
    const params = parseTableParams(
      { page: "3", sort: "-password", q: "  red  ", status: ["active", "x"], other: "1" },
      { sortableIds: ["name"], defaultSort: { id: "name", desc: false }, filterKeys: ["status"] },
    );
    expect(params).toEqual({
      page: 3,
      sort: { id: "name", desc: false },
      search: "red",
      filters: { status: "active" },
    });
  });

  it.each(["0", "-1", "1.5", "abc", undefined])("reads page %s as 1", (page) => {
    expect(parseTableParams({ page }).page).toBe(1);
  });
});
