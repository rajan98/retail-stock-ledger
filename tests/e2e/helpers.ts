// Steps shared by the E2E journeys.
import { expect, type Page } from "@playwright/test";
import { SUPER_ADMIN } from "./env";

export const PHONE = { width: 375, height: 812 };

/** Picks an option of a Radix select. */
export async function choose(page: Page, trigger: string, option: string) {
  await page.locator(trigger).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

export async function openTab(page: Page, name: string) {
  const tab = page.getByRole("tab", { name, exact: true });
  await tab.click();
  await expect(tab).toHaveAttribute("aria-selected", "true");
}

/** The page itself never scrolls sideways; wide content scrolls inside its own container. */
export async function expectNoPageScroll(page: Page, where: string) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, `horizontal page scroll on ${where}`).toBeLessThanOrEqual(0);
}

type NewOrganization = {
  name: string;
  /** The slug the form derives from the name. */
  slug: string;
  docPrefix: string;
  owner: { email: string; password: string; name: string };
  cashier: { email: string; password: string; name: string };
};

/** Creates an active organization with one store ("Paint", code `paint`), its owner and a cashier of that store. */
export async function createOrganizationWithCashier(page: Page, org: NewOrganization) {
  await signIn(page, SUPER_ADMIN);
  await page.goto("/platform/orgs/new");
  await page.locator("#org-name").fill(org.name);
  await expect(page.locator("#org-slug")).toHaveValue(org.slug);
  await choose(page, "#org-status", "Active");
  await page.locator("#store-name").fill("Paint");
  await page.locator("#store-code").fill("paint");
  await page.locator("#store-prefix").fill(org.docPrefix);
  await page.locator("#owner-name").fill(org.owner.name);
  await page.locator("#owner-email").fill(org.owner.email);
  await page.locator("#owner-password").fill(org.owner.password);
  await page.getByRole("button", { name: "Create organization" }).click();
  await expect(page.getByRole("heading", { name: org.name })).toBeVisible();

  await signIn(page, org.owner);
  await page.goto(`/app/${org.slug}/settings/users`);
  await page.getByRole("button", { name: "Add user" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("#add-name").fill(org.cashier.name);
  await dialog.locator("#add-email").fill(org.cashier.email);
  await dialog.locator("#add-password").fill(org.cashier.password);
  // The only store is already chosen.
  await expect(dialog.getByLabel("Paint")).toBeChecked();
  await dialog.getByRole("button", { name: "Add user" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(org.cashier.email).first()).toBeVisible();
}

type NewItem = {
  /** The name the form ends up with; typed unless a group suggests it. */
  name: string;
  group?: string;
  shade?: string;
  packSize: string;
  packUnit: string;
  mrp?: string;
};

/** Creates an item counted in pieces from the item list at `itemsPath` and returns the path of its page. */
export async function createItem(page: Page, itemsPath: string, item: NewItem): Promise<string> {
  await page.goto(itemsPath);
  await page.getByRole("link", { name: "Add item" }).first().click();
  await expect(page.getByRole("heading", { name: "New item" })).toBeVisible();
  if (item.group) await choose(page, "#item-group", item.group);
  if (item.shade) await page.locator("#item-shade").fill(item.shade);
  await page.locator("#item-pack-size").fill(item.packSize);
  await choose(page, "#item-pack-unit", item.packUnit);
  await choose(page, "#item-unit", "PCS · Pieces");
  if (item.mrp) await page.locator("#item-mrp").fill(item.mrp);
  if (!item.group) await page.locator("#item-name").fill(item.name);
  await expect(page.locator("#item-name")).toHaveValue(item.name);
  await page.getByRole("button", { name: "Create item" }).click();
  await expect(page).toHaveURL(/\/items\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: item.name })).toBeVisible();
  return new URL(page.url()).pathname;
}

/** Signs out whoever is signed in and signs `user` in through the login page. */
export async function signIn(page: Page, user: { email: string; password: string }) {
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password").fill(user.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/\/login/);
}
