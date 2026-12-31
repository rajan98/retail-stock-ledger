// The route-handler wrapper: same-origin check, authentication and error statuses.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/core/errors";
import { defineRoute } from "../define-route";

const SITE = "http://localhost:3000";
const session = vi.hoisted(() => ({ signedIn: true }));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/core/env", () => ({ getEnv: () => ({ NEXT_PUBLIC_SITE_URL: "http://localhost:3000" }) }));
vi.mock("@/core/context", () => ({
  getUserContext: async () => (session.signedIn ? { requestId: "r1", userId: "u1", platformRole: null } : null),
  buildRequestContext: async () => null,
}));

const post = (origin?: string) =>
  new Request(`${SITE}/api/test`, { method: "POST", headers: origin ? { origin } : {} });

const handler = vi.fn(async () => Response.json({ ok: true }));
const route = defineRoute({ scope: "user", handler });

const errorOf = async (response: Response) => ((await response.json()) as { error: { code: string } }).error.code;

beforeEach(() => {
  session.signedIn = true;
  handler.mockClear();
});

describe("defineRoute", () => {
  it("refuses a mutating request from another origin, or without one, with 403", async () => {
    for (const request of [post("https://evil.example"), post()]) {
      const response = await route(request);
      expect(response.status).toBe(403);
      expect(await errorOf(response)).toBe("FORBIDDEN");
    }
    expect(handler).not.toHaveBeenCalled();
  });

  it("runs a same-origin request, and a GET without an origin", async () => {
    expect((await route(post(SITE))).status).toBe(200);
    expect((await route(new Request(`${SITE}/api/test`))).status).toBe(200);
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it("answers 401 without a session", async () => {
    session.signedIn = false;
    const response = await route(post(SITE));
    expect(response.status).toBe(401);
    expect(await errorOf(response)).toBe("UNAUTHENTICATED");
    expect(handler).not.toHaveBeenCalled();
  });

  it.each([
    ["NOT_FOUND", 404],
    ["CONFLICT", 409],
    ["VALIDATION", 422],
  ] as const)("maps an AppError %s to %i", async (code, status) => {
    handler.mockRejectedValueOnce(new AppError(code, "Nope."));
    const response = await route(post(SITE));
    expect(response.status).toBe(status);
    expect(await errorOf(response)).toBe(code);
  });
});
