// Inventory journeys (docs/plan/phases/phase-03-inventory-core.md acceptance criteria), in an organization of their own.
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

const OWNER = { email: "inventory-owner@e2e.test", password: "inventory-owner-password", name: "Inventory Owner" };
const CASHIER = {
  email: "inventory-cashier@e2e.test",
  password: "inventory-cashier-password",
  name: "Inventory Cashier",
};
const ORG = "inventory-e2e";
const STORE = `/app/${ORG}/paint`;
const ITEMS = `${STORE}/items`;
const STOCK = `${STORE}/stock`;
const ADJUSTMENTS = `${STOCK}/adjustments`;
const COUNTS = `${STOCK}/counts`;

const PUTTY = "Wall Putty 4 LTR";
const THINNER = "Thinner 1 LTR";

const DOCUMENT_URL = /\/stock\/adjustments\/[0-9a-f-]{36}$/;
const DATE = /^\d{2}\/\d{2}\/\d{4}$/;

test.describe.configure({ mode: "serial" });

let puttyCard = "";
let thinnerCard = "";
let openingPath = "";
let openingNumber = "";
let outPath = "";
let outNumber = "";
let countPath = "";
let countNumber = "";

/** Adds an item to the open document through the item picker. */
async function addLine(page: Page, name: string, line: number) {
  await page.getByRole("combobox").filter({ hasText: "Add item" }).click();
  await page.getByPlaceholder("Add item (name, SKU or brand)").fill(name);
  await page.getByRole("option").filter({ hasText: name }).click();
  await expect(cellName(page, "combobox", "Unit", line)).toHaveText("PCS");
}

/** A control of a document line. The line number is screen reader text, so a space may precede its comma. */
const cellName = (page: Page, role: "textbox" | "combobox", column: string, line: number) =>
  page.getByRole(role, { name: new RegExp(`^${column} ?, line ${line}$`) });
const field = (page: Page, column: string, line: number) => cellName(page, "textbox", column, line);

/** The number in the status header of a posted document. */
async function documentNumber(page: Page, title: string): Promise<string> {
  const header = page.getByRole("region", { name: title, exact: true });
  await expect(header.getByText("Posted", { exact: true }).first()).toBeVisible();
  const heading = (await header.getByRole("heading").textContent()) ?? "";
  const number = heading.replace(title, "").trim();
  expect(number).not.toBe("");
  expect(number).not.toBe("(draft)");
  return number;
}

/** A summary figure of the stock card. */
const fact = (page: Page, label: string) =>
  page
    .locator("dl > div")
    .filter({ has: page.getByText(label, { exact: true }) })
    .locator("dd");

/** The body rows of the desktop table. */
const bodyRows = (page: Page) => page.locator("tbody tr");
const rowOf = (page: Page, text: string): Locator => bodyRows(page).filter({ hasText: text });

/** Columns: item, brand, on hand, status, reorder level, average cost, stock value, selling price. */
async function expectStock(page: Page, name: string, onHand: string, status: string, avg: string, value: string) {
  await expect(rowOf(page, name).getByRole("cell")).toHaveText([name, "—", onHand, status, "—", avg, value, "—"]);
}

/** Columns: date, type, document, in, out, balance, unit cost, value. Newest first. */
async function expectMovements(page: Page, rows: string[][]) {
  await expect(bodyRows(page)).toHaveCount(rows.length);
  for (const [index, cells] of rows.entries()) {
    await expect(bodyRows(page).nth(index).getByRole("cell")).toHaveText([DATE, ...cells]);
  }
}

test("the organization is set up with an owner, a cashier and two items", async ({ page }) => {
  await createOrganizationWithCashier(page, {
    name: "Inventory E2E",
    slug: ORG,
    docPrefix: "IN",
    owner: OWNER,
    cashier: CASHIER,
  });

  await signIn(page, OWNER);
  for (const [name, packSize] of [
    [PUTTY, "4"],
    [THINNER, "1"],
  ]) {
    const path = await createItem(page, ITEMS, { name: name!, packSize: packSize!, packUnit: "LTR · Litre" });
    const card = `${STOCK}/${path.split("/").pop()}`;
    if (name === PUTTY) puttyCard = card;
    else thinnerCard = card;
  }
});

test("the owner enters opening stock with costs", async ({ page }) => {
  await signIn(page, OWNER);
  await page.goto(`${STOCK}/opening`);
  await expect(page.getByRole("heading", { name: "Opening stock" })).toBeVisible();

  await addLine(page, PUTTY, 1);
  await field(page, "Qty", 1).fill("10");
  await field(page, "Cost per base unit", 1).fill("100");
  await addLine(page, THINNER, 2);
  await field(page, "Qty", 2).fill("5");
  await field(page, "Cost per base unit", 2).fill("40");
  await expect(page.getByText("Total value added: ₹1,200.00")).toBeVisible();

  await page.getByRole("button", { name: "Post opening stock" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Post", exact: true }).click();
  await expect(page).toHaveURL(DOCUMENT_URL);
  openingPath = new URL(page.url()).pathname;
  openingNumber = await documentNumber(page, "Opening stock");
  await expect(rowOf(page, PUTTY)).toContainText("₹1,000.00");

  await page.goto(STOCK);
  await expectStock(page, PUTTY, "10 PCS", "In stock", "₹100.00", "₹1,000.00");
  await expectStock(page, THINNER, "5 PCS", "In stock", "₹40.00", "₹200.00");
});

test("an adjustment out below zero posts only after the owner confirms it", async ({ page }) => {
  await signIn(page, OWNER);
  await page.goto(`${ADJUSTMENTS}/new`);
  await expect(page.locator("#adjustment-reason")).toHaveText("Damage");

  await addLine(page, PUTTY, 1);
  await field(page, "Qty", 1).fill("2");
  await addLine(page, THINNER, 2);
  await field(page, "Qty", 2).fill("7");
  await expect(cellName(page, "combobox", "Add or remove", 2)).toHaveText("Remove (out)");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page).toHaveURL(DOCUMENT_URL);
  outPath = new URL(page.url()).pathname;

  const post = async () => {
    await page.getByRole("button", { name: "Post", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Post", exact: true }).click();
    const warning = page.getByRole("dialog", { name: "Stock will go below zero" });
    await expect(warning.getByRole("listitem")).toHaveText([`${THINNER}5 on hand, 7 going out`]);
    return warning;
  };

  // Turning the warning down posts nothing.
  await (await post()).getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Stock adjustment (draft)" })).toBeVisible();

  await (await post()).getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  outNumber = await documentNumber(page, "Stock adjustment");

  await page.goto(STOCK);
  await expectStock(page, PUTTY, "8 PCS", "In stock", "₹100.00", "₹800.00");
  await expectStock(page, THINNER, "-2 PCS", "Negative", "₹40.00", "-₹80.00");
});

test("the owner starts a count and the cashier enters the quantities on a phone", async ({ page }) => {
  await signIn(page, OWNER);
  await page.goto(`${COUNTS}/new`);
  await page.getByRole("button", { name: "Start count" }).click();
  await expect(page).toHaveURL(/\/stock\/counts\/[0-9a-f-]{36}$/);
  countPath = new URL(page.url()).pathname;
  await expect(page.getByText("0 of 2 counted · all saved")).toBeVisible();

  await page.setViewportSize(PHONE);
  await signIn(page, CASHIER);
  await page.goto(countPath);
  await expectNoPageScroll(page, "the count entry");
  await expect(page.getByRole("button", { name: "Post", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Delete draft" })).toHaveCount(0);

  const putty = page.getByRole("textbox", { name: new RegExp(`^${PUTTY}`) });
  const thinner = page.getByRole("textbox", { name: new RegExp(`^${THINNER}`) });
  await putty.fill("9");
  await thinner.fill("1");
  await expect(page.getByText("2 of 2 counted · 2 unsaved")).toBeVisible();
  await page.getByRole("button", { name: "Save counts" }).click();
  await expect(page.getByText("Counts saved.")).toBeVisible();
  await expect(page.getByText("2 of 2 counted · all saved")).toBeVisible();

  await page.reload();
  await expect(putty).toHaveValue("9");
  await expect(thinner).toHaveValue("1");

  await openTab(page, "Review differences");
  await expect(rowOf(page, PUTTY)).toContainText("+1");
  await expect(page.getByRole("columnheader", { name: "Value" })).toHaveCount(0);
  await expect(page.getByText("Value impact")).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText("₹");
  await expectNoPageScroll(page, "the count review of the cashier");
  await expect(page.getByRole("button", { name: "Post", exact: true })).toHaveCount(0);
});

test("the owner reviews and posts the count", async ({ page }) => {
  await signIn(page, OWNER);
  await page.goto(countPath);
  await openTab(page, "Review differences");
  // Item, at start, expected, counted, difference, value.
  await expect(rowOf(page, PUTTY).getByRole("cell").nth(2)).toHaveText("8");
  await expect(rowOf(page, PUTTY).getByRole("cell").nth(4)).toHaveText("+1");
  await expect(rowOf(page, PUTTY).getByRole("cell").nth(5)).toHaveText("₹100.00");
  await expect(rowOf(page, THINNER).getByRole("cell").nth(2)).toHaveText("-2");
  await expect(rowOf(page, THINNER).getByRole("cell").nth(4)).toHaveText("+3");
  await expect(rowOf(page, THINNER).getByRole("cell").nth(5)).toHaveText("₹120.00");
  await expect(page.getByRole("region", { name: "Stock count" })).toContainText("₹220.00");

  await page.getByRole("button", { name: "Post", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Post", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  countNumber = await documentNumber(page, "Stock count");
  await expect(page.getByRole("button", { name: "Cancel document" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Count", exact: true })).toHaveCount(0);
});

test("the stock list and stock cards show the balance and value after all of it", async ({ page }) => {
  await signIn(page, OWNER);
  await page.goto(STOCK);
  await expectStock(page, PUTTY, "9 PCS", "In stock", "₹100.00", "₹900.00");
  await expectStock(page, THINNER, "1 PCS", "In stock", "₹40.00", "₹40.00");

  await page.getByRole("link", { name: PUTTY, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${puttyCard}$`));
  await expect(fact(page, "On hand")).toHaveText("9 PCS");
  await expect(fact(page, "Average cost")).toHaveText("₹100.00");
  await expect(fact(page, "Stock value")).toHaveText("₹900.00");
  await expectMovements(page, [
    ["Count surplus", `Stock count ${countNumber}`, "1 PCS", "—", "9 PCS", "₹100.00", "₹100.00"],
    ["Adjustment out", `Stock adjustment ${outNumber}`, "—", "2 PCS", "8 PCS", "₹100.00", "₹200.00"],
    ["Opening stock", `Opening stock ${openingNumber}`, "10 PCS", "—", "10 PCS", "₹100.00", "₹1,000.00"],
  ]);

  await page.goto(thinnerCard);
  await expect(fact(page, "On hand")).toHaveText("1 PCS");
  await expect(fact(page, "Stock value")).toHaveText("₹40.00");
  await expectMovements(page, [
    ["Count surplus", `Stock count ${countNumber}`, "3 PCS", "—", "1 PCS", "₹40.00", "₹120.00"],
    ["Adjustment out", `Stock adjustment ${outNumber}`, "—", "7 PCS", "-2 PCS", "₹40.00", "₹280.00"],
    ["Opening stock", `Opening stock ${openingNumber}`, "5 PCS", "—", "5 PCS", "₹40.00", "₹200.00"],
  ]);

  // The movement links lead back to the documents.
  await page.getByRole("link", { name: `Stock adjustment ${outNumber}` }).click();
  await expect(page).toHaveURL(new RegExp(`${outPath}$`));

  await page.goto(ITEMS);
  await expect(rowOf(page, PUTTY).getByRole("cell", { name: "9 PCS", exact: true })).toBeVisible();
  await expect(rowOf(page, THINNER).getByRole("cell", { name: "1 PCS", exact: true })).toBeVisible();
});

test("cancelling the posted adjustment restores the stock", async ({ page }) => {
  await signIn(page, OWNER);
  await page.goto(outPath);
  await page.getByRole("button", { name: "Cancel document" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("#document-cancel-reason").fill("Entered by mistake");
  await dialog.getByRole("button", { name: "Cancel document" }).click();
  await expect(dialog).toBeHidden();
  const header = page.getByRole("region", { name: "Stock adjustment" });
  await expect(header.getByText("Cancelled", { exact: true })).toBeVisible();
  await expect(header.getByText("Cancelled: Entered by mistake")).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancel document" })).toHaveCount(0);

  const stockList = await page.goto(STOCK);
  // The owner's page carries the stored costs; the cashier test relies on finding them this way.
  const ownerBody = await stockList!.text();
  for (const cost of ["100.000000", "40.000000", "1100.00", "320.00"]) expect(ownerBody).toContain(cost);
  await expectStock(page, PUTTY, "11 PCS", "In stock", "₹100.00", "₹1,100.00");
  await expectStock(page, THINNER, "8 PCS", "In stock", "₹40.00", "₹320.00");

  await page.goto(puttyCard);
  await expect(bodyRows(page)).toHaveCount(4);
  await expect(bodyRows(page).first().getByRole("cell")).toHaveText([
    DATE,
    "Adjustment out (reversal)",
    `Stock adjustment ${outNumber}`,
    "2 PCS",
    "—",
    "11 PCS",
    "₹100.00",
    "₹200.00",
  ]);
});

test("the cashier sees no costs or values", async ({ page }) => {
  await signIn(page, CASHIER);
  /** Costs and values as they are stored, which must not even reach the browser. */
  const hidden = ["100.000000", "40.000000", "1100.00", "320.00", "1,100.00"];
  const open = async (path: string) => {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(200);
    const body = await response!.text();
    for (const cost of hidden) expect(body, `${cost} in ${path}`).not.toContain(cost);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("main"), path).not.toContainText("₹");
  };

  await open(STOCK);
  await expect(rowOf(page, PUTTY)).toContainText("11 PCS");
  for (const name of ["Avg cost", "Stock value"]) {
    await expect(page.getByRole("columnheader", { name })).toHaveCount(0);
  }

  await open(puttyCard);
  await expect(fact(page, "On hand")).toHaveText("11 PCS");
  await expect(bodyRows(page)).toHaveCount(4);
  for (const name of ["Unit cost", "Value"]) {
    await expect(page.getByRole("columnheader", { name, exact: true })).toHaveCount(0);
  }
  await expect(page.getByText("Average cost")).toHaveCount(0);
  await expect(page.getByText("Stock value")).toHaveCount(0);

  for (const path of [openingPath, outPath, countPath]) {
    await open(path);
    for (const name of ["Cost per base unit", "Unit cost", "Value"]) {
      await expect(page.getByRole("columnheader", { name, exact: true })).toHaveCount(0);
    }
    for (const name of ["Post", "Cancel document", "Delete draft"]) {
      await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
    }
  }

  for (const path of [`${STOCK}/opening`, `${ADJUSTMENTS}/new`, `${COUNTS}/new`]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
  }
});

test("the stock pages fit a phone without horizontal page scroll", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await signIn(page, OWNER);

  const visit = async (path: string, text: string | RegExp) => {
    await page.goto(path);
    await expect(page.locator("main").getByText(text).filter({ visible: true }).first()).toBeVisible();
    await expectNoPageScroll(page, path);
  };

  await visit(ITEMS, PUTTY);
  await visit(STOCK, PUTTY);
  await visit(puttyCard, "Movements");
  await visit(ADJUSTMENTS, outNumber);
  await visit(COUNTS, countNumber);

  for (const path of [openingPath, outPath]) {
    await visit(path, PUTTY);
    await openTab(page, "Ledger effects");
    await expectNoPageScroll(page, `the ledger effects of ${path}`);
    await openTab(page, "History");
    await expectNoPageScroll(page, `the history of ${path}`);
  }

  await visit(countPath, PUTTY);
  for (const tab of ["Stock effects", "History"]) {
    await openTab(page, tab);
    await expectNoPageScroll(page, `${tab} of the count`);
  }

  for (const path of [`${ADJUSTMENTS}/new`, `${STOCK}/opening`]) {
    await page.goto(path);
    await addLine(page, PUTTY, 1);
    await field(page, "Qty", 1).fill("1");
    await expectNoPageScroll(page, `${path} with a line`);
  }

  await page.goto(`${COUNTS}/new`);
  await choose(page, "#scope", "Chosen items");
  await page.getByRole("combobox").filter({ hasText: "Add an item" }).click();
  await page.getByPlaceholder("Add an item…").fill(THINNER);
  await page.getByRole("option").filter({ hasText: THINNER }).click();
  await expect(page.getByRole("button", { name: `Remove ${THINNER}` })).toBeVisible();
  await expectNoPageScroll(page, "a new count of chosen items");
});
