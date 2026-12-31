import "server-only";
import { newId } from "@/core/ids";
import type { RequestInfo } from "./types";

/** Request metadata for rate limits and audit rows. Vercel sets `x-forwarded-for` itself. */
export function getRequestInfo(headers: Headers): RequestInfo {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return {
    requestId: headers.get("x-vercel-id") ?? newId(),
    ip: forwarded || headers.get("x-real-ip") || "unknown",
    userAgent: headers.get("user-agent")?.slice(0, 500) ?? null,
  };
}
