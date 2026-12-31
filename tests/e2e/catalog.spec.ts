// Catalog journeys (docs/plan/phases/phase-02-catalog.md acceptance criteria), in an organization of their own.
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  choose,
  createItem,
  createOrganizationWithCashier,
  expectNoPageScroll,
  openTab,
  PHONE,
  signIn,
} from "./helpers";

const OWNER = { email: "catalog-owner@e2e.test", password: "catalog-owner-password", name: "Catalog Owner" };
const CASHIER = { email: "catalog-cashier@e2e.test", password: "catalog-cashier-password", name: "Catalog Cashier" };
const ORG = "catalog-e2e";
const STORE = `/app/${ORG}/paint`;
const ITEMS = `${STORE}/items`;

// The spelling of the legacy ledger (01-legacy-ledger-analysis §2 row 1).
const LEGACY_NAME = "Fevocol HeatX NF 1Lit";
const LEGACY_ALIAS = "Fevicol Heatx NF (1-Liter)";
const SHADE_NAME = "Asian Paints Apcolite Premium Enamel Signal Red 1 LTR";

/** Adds a record on a catalog master page. An empty list offers the button twice. */
async function addMaster(page: Page, path: string, noun: string, fill: (dialog: Locator) => Promise<void>) {
  await page.goto(`${STORE}/catalog/${path}`);
  await page
    .getByRole("button", { name: `Add ${noun}` })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await fill(dialog);
  await dialog.getByRole("button", { name: `Add ${noun}` }).click();
  await expect(dialog).toBeHidden();
}

const priceRows = (page: Page) => page.getByRole("row").filter({ hasText: "Selling price" });

test.describe.configure({ mode: "serial" });

let legacyItem = "";
let shadeItem = "";

test("the organization is set up with an owner and a cashier", async ({ page }) => {
  await createOrganizationWithCashier(page, {
    name: "Catalog E2E",
    slug: ORG,
    docPrefix: "CP",
    owner: OWNER,
    cashier: CASHIER,
  });
});

test("the owner adds brands, categories and groups, then items like the legacy ledger", async ({ page }) => {
  await signIn(page, OWNER);

  for (const brand of ["Fevicol", "Asian Paints"]) {
    await addMaster(page, "brands", "brand", (dialog) => dialog.locator("#brand-name").fill(brand));
    await expect(page.getByRole("cell", { name: brand, exact: true })).toBeVisible();
  }
  for (const category of ["Adhesives", "Paint"]) {
    await addMaster(page, "categories", "category", async (dialog) => {
      await dialog.locator("#category-name").fill(category);
      await dialog.locator("#category-gst").fill("18");
    });
    await expect(page.getByRole("cell", { name: category, exact: true })).toBeVisible();
  }
  for (const [group, brand, category] of [
    ["Fevicol HeatX", "Fevicol", "Adhesives"],
    ["Apcolite Premium Enamel", "Asian Paints", "Paint"],
  ]) {
    await addMaster(page, "groups", "item group", async (dialog) => {
      await dialog.locator("#group-name").fill(group!);
      await choose(page, "#group-brand", brand!);
      await choose(page, "#group-category", category!);
    });
    await expect(page.getByRole("cell", { name: group, exact: true })).toBeVisible();
  }

  // One group in four pack sizes: the name, brand and category follow the group.
  for (const [packSize, unit, packUnit] of [
    ["500", "ML", "ML · Millilitre"],
    ["1", "LTR", "LTR · Litre"],
    ["5", "LTR", "LTR · Litre"],
    ["20", "LTR", "LTR · Litre"],
  ]) {
    await createItem(page, ITEMS, {
      name: `Fevicol HeatX ${packSize} ${unit}`,
      group: "Fevicol HeatX",
      packSize: packSize!,
      packUnit: packUnit!,
    });
  }
  await expect(page.locator("#item-brand")).toHaveText("Fevicol");
  await expect(page.locator("#item-category")).toHaveText("Adhesives");

  // One group in two shades.
  for (const shade of ["Signal Red", "Ivory"]) {
    const path = await createItem(page, ITEMS, {
      name: `Asian Paints Apcolite Premium Enamel ${shade} 1 LTR`,
      group: "Apcolite Premium Enamel",
      shade,
      packSize: "1",
      packUnit: "LTR · Litre",
    });
    if (shade === "Signal Red") shadeItem = path;
  }

  // The legacy spelling, typed as it is on the bill and without a brand.
  legacyItem = await createItem(page, ITEMS, {
    name: LEGACY_NAME,
    packSize: "1",
    packUnit: "LTR · Litre",
    mrp: "300",
  });

  await page.goto(ITEMS);
  await expect(page.getByText("7 results")).toBeVisible();
});

test("the owner sets a selling price, sees its history and finds the item by another spelling", async ({ page }) => {
  await signIn(page, OWNER);
  await page.goto(legacyItem);
  await openTab(page, "Pricing (this store)");
  await page.locator("#pricing-selling").fill("260");
  await page.getByRole("button", { name: "Save pricing" }).click();
  await expect(page.getByText("Pricing saved.")).toBeVisible();

  await openTab(page, "Price history");
  const selling = priceRows(page);
  await expect(selling).toHaveCount(1);
  await expect(selling).toContainText("₹260.00");
  await expect(selling).toContainText(OWNER.name);
  await expect(selling).toContainText(/\d{2}\/\d{2}\/\d{4}, \d{2}:\d{2} [ap]m/i);
  await expect(page.getByRole("row").filter({ hasText: "MRP" })).toContainText("₹300.00");

  await page.goto(ITEMS);
  await page.getByRole("searchbox", { name: "Search items" }).fill("fevicol heatx 1l");
  await expect(page).toHaveURL(/q=fevicol/);
  await expect(page.getByRole("link", { name: LEGACY_NAME, exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Fevicol HeatX 1 LTR", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: SHADE_NAME, exact: true })).toHaveCount(0);
});

test("the owner uses the Aliases and Units tabs", async ({ page }) => {
  await signIn(page, OWNER);
  await page.goto(legacyItem);

  await openTab(page, "Aliases");
  await page.locator("#new-alias").fill(LEGACY_ALIAS);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("list", { name: "Aliases" })).toContainText(LEGACY_ALIAS);
  await expect(page.locator("#new-alias")).toHaveValue("");

  await openTab(page, "Units");
  await expect(page.getByText("Stock is counted in PCS.")).toBeVisible();
  await choose(page, "#conversion-unit", "BOX · Box");
  await page.locator("#conversion-factor").fill("12");
  await page.getByRole("button", { name: "Save unit" }).click();
  await expect(page.getByRole("cell", { name: "1 BOX = 12 PCS" })).toBeVisible();
});

test("bulk pricing changes a price and sets another", async ({ page }) => {
  await signIn(page, OWNER);
  await page.goto(ITEMS);
  await page.getByRole("link", { name: "Bulk pricing" }).click();
  await expect(page.getByRole("heading", { name: "Bulk pricing" })).toBeVisible();

  const price = (name: string) => page.getByRole("textbox", { name: `Selling price of ${name}`, exact: true });
  await expect(price(LEGACY_NAME)).toHaveValue("260");
  await price(LEGACY_NAME).fill("275");
  await price("Fevicol HeatX 5 LTR").fill("1200");
  await expect(page.getByText("2 unsaved items")).toBeVisible();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Updated 2 items.")).toBeVisible();
  await expect(page.getByText("No unsaved changes")).toBeVisible();
  // The grid shows the stored values, also after a reload.
  await expect(price(LEGACY_NAME)).toHaveValue("275");
  await page.reload();
  await expect(price(LEGACY_NAME)).toHaveValue("275");
  await expect(price("Fevicol HeatX 5 LTR")).toHaveValue("1200");

  await page.goto(legacyItem);
  await openTab(page, "Price history");
  await expect(priceRows(page)).toHaveCount(2);
  await expect(priceRows(page).first()).toContainText("₹260.00");
  await expect(priceRows(page).first()).toContainText("₹275.00");
  await openTab(page, "Pricing (this store)");
  await expect(page.locator("#pricing-selling")).toHaveValue("275");
});

test("the item pages fit a phone without horizontal page scroll", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await signIn(page, OWNER);

  await page.goto(ITEMS);
  await expect(page.getByRole("link", { name: SHADE_NAME, exact: true })).toBeVisible();
  await expectNoPageScroll(page, "the item list");

  for (const path of [shadeItem, legacyItem]) {
    await page.goto(path);
    for (const tab of ["Details", "Pricing (this store)", "Units", "Aliases", "Price history"]) {
      await openTab(page, tab);
      await expectNoPageScroll(page, `${tab} of ${path}`);
    }
  }
});

test("the cashier reads items but cannot change them", async ({ page }) => {
  await signIn(page, CASHIER);

  await page.goto(ITEMS);
  await expect(page.getByRole("link", { name: LEGACY_NAME, exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Add item" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Bulk pricing" })).toHaveCount(0);
  await page.getByRole("row").filter({ hasText: LEGACY_NAME }).getByRole("button", { name: "Row actions" }).click();
  await expect(page.getByRole("menuitem")).toHaveText(["View"]);
  await page.getByRole("menuitem", { name: "View" }).click();

  await expect(page).toHaveURL(new RegExp(`${legacyItem}$`));
  await expect(page.getByRole("heading", { name: LEGACY_NAME })).toBeVisible();
  await expect(page.getByRole("button", { name: "Deactivate" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Save item" })).toHaveCount(0);
  await expect(page.locator("#item-name")).toHaveCount(0);

  await openTab(page, "Pricing (this store)");
  // Every tab panel stays mounted, so look only in the open one.
  await expect(page.getByRole("tabpanel", { name: "Pricing (this store)" }).getByText("₹275.00")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save pricing" })).toHaveCount(0);
  await expect(page.locator("#pricing-selling")).toHaveCount(0);

  await openTab(page, "Units");
  await expect(page.getByRole("cell", { name: "1 BOX = 12 PCS" })).toBeVisible();
  for (const name of ["Save unit", "Edit", "Remove"]) {
    await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
  }

  await openTab(page, "Aliases");
  await expect(page.getByRole("list", { name: "Aliases" })).toContainText(LEGACY_ALIAS);
  await expect(page.locator("#new-alias")).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Aliases" }).getByRole("button")).toHaveCount(0);

  await page.goto(`${STORE}/catalog/brands`);
  await expect(page.getByRole("cell", { name: "Fevicol", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add brand" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Row actions" })).toHaveCount(0);

  for (const path of [`${ITEMS}/new`, `${ITEMS}/bulk-pricing`]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
    await expect(page.getByRole("button", { name: /Create item|Save changes/ })).toHaveCount(0);
  }
});
