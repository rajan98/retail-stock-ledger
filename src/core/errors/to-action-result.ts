import { z } from "zod";
import { logger } from "@/core/logger";
import { AppError, type ErrorCode } from "./app-error";

export type FieldErrors = Record<string, string[]>;

export type ActionError = {
  code: ErrorCode;
  message: string;
  fieldErrors?: FieldErrors;
  details?: unknown;
};

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: ActionError };

/** Converts any thrown value into a safe failed result. Unknown errors are logged and hidden. */
export function toActionResult(error: unknown, context: { requestId?: string } = {}): ActionResult<never> {
  // INTERNAL errors carry operational details, so they are treated like unknown errors.
  if (error instanceof AppError && error.code !== "INTERNAL") {
    return { ok: false, error: { code: error.code, message: error.message, details: error.details } };
  }
  if (error instanceof z.ZodError) {
    const fieldErrors: FieldErrors = {};
    for (const issue of error.issues) {
      (fieldErrors[issue.path.join(".")] ??= []).push(issue.message);
    }
    return { ok: false, error: { code: "VALIDATION", message: "Please check the highlighted fields.", fieldErrors } };
  }
  logger.error("Unhandled error", { ...context, error });
  return { ok: false, error: { code: "INTERNAL", message: "Something went wrong. Please try again." } };
}
