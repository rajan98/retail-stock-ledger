import { describe, expect, it } from "vitest";
import { containsPattern } from "../like";

describe("containsPattern", () => {
  it("matches the text anywhere and takes LIKE wildcards literally", () => {
    expect(containsPattern("paint")).toBe("%paint%");
    expect(containsPattern("50%_a\\b")).toBe("%50\\%\\_a\\\\b%");
  });
});
