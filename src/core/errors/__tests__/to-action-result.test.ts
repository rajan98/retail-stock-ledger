import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AppError, toActionResult } from "@/core/errors";
import { logger } from "@/core/logger";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("toActionResult", () => {
  it("maps AppError", () => {
    const error = new AppError("CONFLICT", "Already exists", { details: { id: "1" } });
    expect(error.status).toBe(409);
    expect(toActionResult(error)).toEqual({
      ok: false,
      error: { code: "CONFLICT", message: "Already exists", details: { id: "1" } },
    });
  });

  it("maps ZodError to fieldErrors keyed by path", () => {
    const schema = z.object({
      name: z.string().min(2, "Too short").regex(/^\d+$/, "Digits only"),
      lines: z.array(z.object({ qty: z.string() })),
    });
    const parsed = schema.safeParse({ name: "a", lines: [{}] });
    const result = toActionResult(parsed.error);
    expect(result).toMatchObject({ ok: false, error: { code: "VALIDATION" } });
    if (result.ok) return;
    expect(result.error.fieldErrors?.name).toEqual(["Too short", "Digits only"]);
    expect(result.error.fieldErrors?.["lines.0.qty"]).toHaveLength(1);
  });

  it("hides unknown errors and logs them", () => {
    const log = vi.spyOn(logger, "error").mockImplementation(() => {});
    const error = new Error("password authentication failed for rsl_app");
    const result = toActionResult(error, { requestId: "r1" });
    expect(result).toMatchObject({ ok: false, error: { code: "INTERNAL" } });
    expect(JSON.stringify(result)).not.toContain("rsl_app");
    expect(log).toHaveBeenCalledWith("Unhandled error", { requestId: "r1", error });
  });
});
