import { describe, expect, it } from "vitest";
import { landingPath, parseLastStore, storeCodeFromPath, switchStorePath } from "../store-path";

const ID = "01890a5d-ac96-774b-bcce-b302099a8057";
const target = { orgSlug: "beta", storeCode: "paint" };

describe("storeCodeFromPath", () => {
  it("reads the store of store pages only", () => {
    expect(storeCodeFromPath("/app/acme/main", "acme")).toBe("main");
    expect(storeCodeFromPath("/app/acme/main/sales/new", "acme")).toBe("main");
    expect(storeCodeFromPath("/app/acme/settings/users", "acme")).toBeNull();
    expect(storeCodeFromPath("/app/acme/overview", "acme")).toBeNull();
    expect(storeCodeFromPath("/app/other/main", "acme")).toBeNull();
    expect(storeCodeFromPath("/platform/orgs", "acme")).toBeNull();
  });
});

describe("switchStorePath", () => {
  it.each([
    ["/app/acme/main", "/app/beta/paint"],
    ["/app/acme/main/sales", "/app/beta/paint/sales"],
    ["/app/acme/main/sales/daily-summary/new", "/app/beta/paint/sales/daily-summary/new"],
    [`/app/acme/main/sales/${ID}`, "/app/beta/paint/sales"],
    [`/app/acme/main/sales/${ID}/print`, "/app/beta/paint/sales"],
    [`/app/acme/main/suppliers/payments/${ID}`, "/app/beta/paint/suppliers/payments"],
    ["/app/acme/settings/stores", "/app/beta/paint"],
    ["/app/acme/overview", "/app/beta/paint"],
    ["/app/no-access", "/app/beta/paint"],
    ["/account/password", "/app/beta/paint"],
  ])("maps %s to %s", (from, to) => {
    expect(switchStorePath(from, target)).toBe(to);
  });
});

describe("landingPath", () => {
  const orgs = [
    { orgSlug: "empty", stores: [] },
    { orgSlug: "acme", stores: [{ code: "main" }, { code: "paint" }] },
  ];

  it("returns to the last used store while it is accessible", () => {
    expect(landingPath(orgs, "acme/paint", false)).toBe("/app/acme/paint");
  });

  it("otherwise opens the first accessible store", () => {
    expect(landingPath(orgs, "acme/closed", false)).toBe("/app/acme/main");
    expect(landingPath(orgs, undefined, true)).toBe("/app/acme/main");
  });

  it("falls back to the platform console or no-access", () => {
    expect(landingPath([], "acme/main", true)).toBe("/platform");
    expect(landingPath([{ orgSlug: "empty", stores: [] }], undefined, false)).toBe("/app/no-access");
  });

  it("ignores a malformed cookie", () => {
    expect(parseLastStore("acme")).toBeNull();
    expect(parseLastStore("acme/main/extra")).toBeNull();
    expect(parseLastStore("")).toBeNull();
  });
});
