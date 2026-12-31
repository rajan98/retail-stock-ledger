import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { logger } from "@/core/logger";

const methods = ["debug", "info", "warn", "error"] as const;

beforeEach(() => {
  for (const method of methods) vi.spyOn(console, method).mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const lastLine = (method: (typeof methods)[number]) =>
  JSON.parse(vi.mocked(console[method]).mock.lastCall![0] as string) as Record<string, unknown>;

describe("logger", () => {
  it("writes one JSON line and keeps level and msg", () => {
    logger.info("hello", { requestId: "r1", msg: "other", level: "other" });
    expect(lastLine("info")).toEqual({ level: "info", msg: "hello", requestId: "r1" });
  });

  it("filters by LOG_LEVEL, defaulting to info", () => {
    vi.stubEnv("LOG_LEVEL", "");
    logger.debug("hidden");
    expect(console.debug).not.toHaveBeenCalled();

    vi.stubEnv("LOG_LEVEL", "error");
    logger.warn("hidden");
    expect(console.warn).not.toHaveBeenCalled();

    vi.stubEnv("LOG_LEVEL", "debug");
    logger.debug("shown");
    expect(console.debug).toHaveBeenCalledOnce();
  });

  it("serializes errors with their cause", () => {
    logger.error("failed", { error: new TypeError("outer", { cause: new Error("inner") }) });
    expect(lastLine("error").error).toMatchObject({
      name: "TypeError",
      message: "outer",
      stack: expect.stringContaining("outer"),
      cause: { name: "Error", message: "inner" },
    });
  });

  it("handles bigint and circular references without marking repeated values", () => {
    const circular: Record<string, unknown> = { id: BigInt(10) };
    circular.self = circular;
    const shared = { a: 1 };
    const error = new Error("loop");
    error.cause = error;
    logger.info("odd", { circular, first: shared, second: shared, error });
    expect(lastLine("info")).toMatchObject({
      circular: { id: "10", self: "[Circular]" },
      first: { a: 1 },
      second: { a: 1 },
      error: { message: "loop", cause: "[Circular]" },
    });
  });

  it("redacts query parameter values from database errors", () => {
    logger.error("db", { error: new Error("Failed query: insert into x values ($1)\nparams: secret\nhash") });
    const line = vi.mocked(console.error).mock.lastCall![0] as string;
    expect(line).not.toMatch(/secret|hash/);
    expect(line).toContain("params: [redacted]");
  });

  it("never throws", () => {
    const hostile = {
      get boom(): never {
        throw new Error("getter");
      },
    };
    expect(() => logger.error("bad", hostile)).not.toThrow();
    expect(lastLine("error")).toMatchObject({ level: "error", msg: "bad" });

    vi.mocked(console.error).mockImplementation(() => {
      throw new Error("console down");
    });
    expect(() => logger.error("bad")).not.toThrow();
  });
});
