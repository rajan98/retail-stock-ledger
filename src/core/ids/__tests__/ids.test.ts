import { describe, expect, it } from "vitest";
import { newId } from "@/core/ids";

describe("newId", () => {
  it("returns time-ordered UUID v7 values", () => {
    const ids = Array.from({ length: 100 }, () => newId());
    expect(ids[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect([...ids].sort()).toEqual(ids);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
