import { describe, expect, it } from "vitest";
import { bundledEnvFiles } from "../env-files";

describe("bundledEnvFiles", () => {
  it("flags every env file OpenNext could bundle, but not the example", () => {
    const files = [".env", ".env.local", ".env.test.local", ".env.development", ".env.example", ".envrc", "a.env"];
    expect(bundledEnvFiles(files)).toEqual([".env", ".env.local", ".env.test.local", ".env.development"]);
  });
});
