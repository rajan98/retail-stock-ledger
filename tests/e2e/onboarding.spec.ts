// Journeys 1 and 2 of docs/spec/08-testing-and-quality.md §3, and switching stores across organizations.
import { expect, test, type Page } from "@playwright/test";
import { SUPER_ADMIN } from "./env";

const OWNER = { email: "owner@e2e.test", password: "owner-e2e-password" };
const OWNER_NEW_PASSWORD = "owner-e2e-password-2";
const CASHIER = { email: "cashier@e2e.test", password: "cashier-e2e-password" };
const ORG = "purnima-e2e";
const SECOND_ORG = "sharma-e2e";

async function signIn(page: Page, user: { email: string; password: string }) {
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password").fill(user.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

test.describe.configure({ mode: "serial" });

test("super admin creates an organization with two stores allowed and its owner", async ({ page }) => {
  await signIn(page, SUPER_ADMIN);
  await expect(page).toHaveURL(/\/platform/);
  await page.goto("/platform/orgs/new");
  await page.locator("#org-name").fill("Purnima E2E");
  await expect(page.locator("#org-slug")).toHaveValue(ORG);
  await page.locator("#org-status").click();
  await page.getByRole("option", { name: "Active" }).click();
  await page.locator("#entitlement-stores-max").fill("2");
  await page.locator("#with-store").click();
  await page.locator("#owner-name").fill("Olive Owner");
  await page.locator("#owner-email").fill(OWNER.email);
  await page.locator("#owner-password").fill(OWNER.password);
  await page.getByRole("button", { name: "Create organization" }).click();
  await expect(page.getByRole("heading", { name: "Purnima E2E" })).toBeVisible();
});

test("owner creates two stores and a cashier limited to the first", async ({ page }) => {
  await signIn(page, OWNER);
  for (const [name, code, prefix] of [
    ["Hardware", "hardware", "HW"],
    ["Electronics", "electronics", "EL"],
  ]) {
    await page.goto(`/app/${ORG}/settings/stores/new`);
    await page.locator("#store-name").fill(name!);
    await page.locator("#store-code").fill(code!);
    await page.locator("#store-doc-prefix").fill(prefix!);
    await page.getByRole("button", { name: "Create store" }).click();
    await expect(page).toHaveURL(new RegExp(`/app/${ORG}/settings/stores$`));
    await expect(page.getByText(name!).first()).toBeVisible();
  }

  // The plan allows two stores.
  await page.goto(`/app/${ORG}/settings/stores/new`);
  await page.locator("#store-name").fill("Third");
  await page.locator("#store-code").fill("third");
  await page.locator("#store-doc-prefix").fill("TH");
  await page.getByRole("button", { name: "Create store" }).click();
  // The server's refusal, inside the form. The page's own warning banner is a different, longer text.
  await expect(page.locator("form").getByRole("alert")).toHaveText("Your plan allows 2 active stores.");

  // Deactivate and activate again from the row menu; the page stays usable after each dialog.
  await page.goto(`/app/${ORG}/settings/stores`);
  const row = page.getByRole("row").filter({ hasText: "Electronics" });
  for (const [action, status] of [
    ["Deactivate", "Inactive"],
    ["Activate", "Active"],
  ]) {
    await row.getByRole("button", { name: "Row actions" }).click();
    await page.getByRole("menuitem", { name: action, exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: action, exact: true }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(row.getByText(status!, { exact: true })).toBeVisible();
  }

  await page.goto(`/app/${ORG}/settings/users`);
  await page.getByRole("button", { name: "Add user" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("#add-name").fill("Chris Cashier");
  await dialog.locator("#add-email").fill(CASHIER.email);
  await dialog.locator("#add-password").fill(CASHIER.password);
  await dialog.getByLabel("Hardware").click();
  await dialog.getByRole("button", { name: "Add user" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(CASHIER.email).first()).toBeVisible();

  // The switcher moves between the owner's stores.
  await page.goto(`/app/${ORG}/hardware`);
  await page.getByRole("button", { name: "Switch store" }).click();
  await page.getByRole("option", { name: "Electronics" }).click();
  await expect(page).toHaveURL(new RegExp(`/app/${ORG}/electronics$`));
});

test("the cashier sees only the assigned store", async ({ page }) => {
  await signIn(page, CASHIER);
  await expect(page).toHaveURL(new RegExp(`/app/${ORG}/hardware$`));
  await page.getByRole("button", { name: "Switch store" }).click();
  await expect(page.getByRole("option", { name: "Hardware" })).toBeVisible();
  await expect(page.getByRole("option", { name: "Electronics" })).toHaveCount(0);

  for (const path of [`/app/${ORG}/electronics`, `/app/${ORG}/settings/stores`, `/app/${ORG}/overview`, "/platform"]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
  }
});

test("an owner of two organizations gets a new password and switches between their stores", async ({ page }) => {
  await signIn(page, SUPER_ADMIN);
  await page.goto("/platform/orgs/new");
  await page.locator("#org-name").fill("Sharma E2E");
  await page.locator("#org-status").click();
  await page.getByRole("option", { name: "Active" }).click();
  await page.locator("#store-name").fill("Paint");
  await page.locator("#store-code").fill("paint");
  await page.locator("#store-prefix").fill("PT");
  await page.locator("#owner-name").fill("Olive Owner");
  await page.locator("#owner-email").fill(OWNER.email);
  await page.locator("#owner-password").fill(OWNER_NEW_PASSWORD);
  await page.getByRole("button", { name: "Create organization" }).click();
  await expect(page.getByRole("heading", { name: "Sharma E2E" })).toBeVisible();

  await signIn(page, { email: OWNER.email, password: OWNER_NEW_PASSWORD });
  await page.goto(`/app/${ORG}/hardware`);
  await page.getByRole("button", { name: "Switch store" }).click();
  await page.getByRole("option", { name: "Paint" }).click();
  await expect(page).toHaveURL(new RegExp(`/app/${SECOND_ORG}/paint$`));
  await page.getByRole("button", { name: "Switch store" }).click();
  await page.getByRole("option", { name: "Hardware" }).click();
  await expect(page).toHaveURL(new RegExp(`/app/${ORG}/hardware$`));
});
