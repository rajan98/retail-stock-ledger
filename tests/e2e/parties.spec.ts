// Party journeys (docs/plan/phases/phase-04-parties-ledger.md acceptance criteria), in an organization of their own.
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { E2E_DB_URL_FILE } from "./env";
import { choose, createOrganizationWithCashier, expectNoPageScroll, openTab, PHONE, signIn } from "./helpers";

const OWNER = { email: "parties-owner@e2e.test", password: "parties-owner-password", name: "Parties Owner" };
const CASHIER = { email: "parties-cashier@e2e.test", password: "parties-cashier-password", name: "Parties Cashier" };
const ORG = "parties-e2e";
const STORE = `/app/${ORG}/paint`;
const SUPPLIERS = `${STORE}/suppliers`;
const CUSTOMERS = `${STORE}/customers`;
const OPENING = `${STORE}/parties/opening-balances`;

const SUPPLIER = "Asian Paints Depot";
const GSTIN = "27AAPFU0939F1ZV";
const CREDIT_CUSTOMER = "Ravi Painter";
const ADVANCE_CUSTOMER = "Meena Traders";
const COUNTER_CUSTOMER = "Kiran Hardware";
const WALK_IN = "Walk-in Customer";

const UUID_URL = (list: string) => new RegExp(`/${list}/[0-9a-f-]{36}$`);

/** The store's business date this many days ago, as `yyyy-MM-dd`. */
const daysAgo = (days: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(Date.now() - days * 86_400_000));
const shown = (date: string) => date.split("-").reverse().join("/");

const TODAY = daysAgo(0);
/** Before the current financial year, which starts at most 366 days ago, and in the 90+ aging bucket. */
const PAYABLE_DATE = daysAgo(400);
const RECEIVABLE_DATE = daysAgo(45);

test.describe.configure({ mode: "serial" });

let supplierPath = "";
let creditPath = "";
let advancePath = "";
let walkInPath = "";
let receivableNumber = "";

/**
 * The walk-in customer is created by its first use, which no screen has before Sales (P06), so the journeys insert it
 * into the throwaway database the way `getWalkInCustomer` would.
 */
async function insertWalkInCustomer() {
  const sql = postgres(readFileSync(E2E_DB_URL_FILE, "utf8"), { max: 1, onnotice: () => {} });
  try {
    const rows = await sql`
      insert into rsl.rsl_customers (id, org_id, code, name, customer_type, is_walk_in)
      select gen_random_uuid(), id, 'WALK-IN', ${WALK_IN}, 'walk_in', true
      from rsl.rsl_organizations where slug = ${ORG}
      returning id`;
    expect(rows).toHaveLength(1);
    walkInPath = `${CUSTOMERS}/${rows[0]!.id as string}`;
  } finally {
    await sql.end();
  }
}

const bodyRows = (page: Page) => page.locator("tbody tr");
const rowOf = (page: Page, text: string) => bodyRows(page).filter({ hasText: text });

/** A figure of the balance header of a party page. */
const figure = (page: Page, label: string) =>
  page
    .getByRole("region", { name: "Balance" })
    .locator("dl > div")
    .filter({ has: page.getByText(label, { exact: true }) })
    .locator("dd")
    .first();

/** The 0-30, 31-60, 61-90 and 90+ amounts of a party page. */
const aging = (page: Page) => page.locator('dl[aria-label="Aging of open amounts"] dd');

/** Columns: supplier, code, contact, phone, GSTIN, balance, overdue, status, actions. */
async function expectSupplierRow(page: Page, balance: string, overdue: string) {
  await expect(rowOf(page, SUPPLIER).getByRole("cell")).toHaveText([
    SUPPLIER,
    "SUP-0001",
    "Suresh Shah",
    "98200 12345",
    GSTIN,
    balance,
    overdue,
    "Active",
    "",
  ]);
}

/** Columns: customer, code, phone, type, credit limit, receivable, overdue, status, actions. */
async function expectCustomerRow(page: Page, name: string, limit: string, receivable: string, overdue: string) {
  const cells = rowOf(page, name).getByRole("cell");
  await expect(cells.nth(4)).toHaveText(limit);
  await expect(cells.nth(5)).toHaveText(receivable);
  await expect(cells.nth(6)).toHaveText(overdue);
}

/** One row of the opening balance entry grid. */
const entry = (page: Page, row: number) => page.locator("main form ol > li").nth(row - 1);

async function chooseParty(page: Page, row: number, noun: "Supplier" | "Customer", name: string) {
  await entry(page, row).getByLabel(noun, { exact: true }).click();
  await page.getByPlaceholder(`Choose a ${noun.toLowerCase()}…`).fill(name);
  await page.getByRole("option").filter({ hasText: name }).click();
  await expect(entry(page, row).getByLabel(noun, { exact: true })).toHaveText(name);
}

async function chooseOption(page: Page, row: number, label: string, option: string) {
  await entry(page, row).getByLabel(label, { exact: true }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

async function createCustomer(page: Page, name: string, phone: string) {
  await page.goto(CUSTOMERS);
  await page.getByRole("link", { name: "Add customer" }).first().click();
  await expect(page.getByRole("heading", { name: "New customer" })).toBeVisible();
  await page.locator("#customer-name").fill(name);
  await page.locator("#customer-phone").fill(phone);
}

async function saveCustomer(page: Page, name: string) {
  await page.getByRole("button", { name: "Create customer" }).click();
  await expect(page).toHaveURL(UUID_URL("customers"));
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  return new URL(page.url()).pathname;
}

test("the organization is set up with an owner and a cashier", async ({ page }) => {
  await createOrganizationWithCashier(page, {
    name: "Parties E2E",
    slug: ORG,
    docPrefix: "PA",
    owner: OWNER,
    cashier: CASHIER,
  });
});

test("the owner adds a supplier and the GSTIN fills in the state", async ({ page }) => {
  await signIn(page, OWNER);
  await page.goto(SUPPLIERS);
  await page.getByRole("link", { name: "Add supplier" }).first().click();
  await expect(page.getByRole("heading", { name: "New supplier" })).toBeVisible();

  await page.locator("#supplier-name").fill(SUPPLIER);
  await page.locator("#supplier-contact").fill("Suresh Shah");
  await page.locator("#supplier-phone").fill("98200 12345");
  await expect(page.locator("#supplier-state")).toHaveText("Not set");
  await page.locator("#supplier-gstin").fill(GSTIN.toLowerCase());
  await expect(page.locator("#supplier-state")).toHaveText("27 · Maharashtra");
  await page.locator("#supplier-terms").fill("30");
  await page.getByRole("button", { name: "Create supplier" }).click();

  await expect(page).toHaveURL(UUID_URL("suppliers"));
  supplierPath = new URL(page.url()).pathname;
  await expect(page.getByRole("heading", { name: SUPPLIER, level: 1 })).toBeVisible();
  await expect(page.locator("main")).toContainText(`SUP-0001 · 98200 12345 · ${GSTIN}`);
  await expect(figure(page, "Payable")).toHaveText("₹0.00");
  await openTab(page, "Details");
  await expect(page.locator("#supplier-gstin")).toHaveValue(GSTIN);
  await expect(page.locator("#supplier-state")).toHaveText("27 · Maharashtra");
});

test("the owner adds customers and a duplicate phone number is explained", async ({ page }) => {
  await signIn(page, OWNER);

  await createCustomer(page, CREDIT_CUSTOMER, "98765 43210");
  await choose(page, "#customer-type", "Painter");
  await page.getByLabel("Allow credit").check();
  await page.locator("#customer-credit-limit").fill("50000");
  creditPath = await saveCustomer(page, CREDIT_CUSTOMER);
  await expect(figure(page, "Receivable")).toHaveText("₹0.00");
  await expect(figure(page, "Credit limit")).toHaveText("₹50,000.00");

  // The same number in another spelling.
  await createCustomer(page, ADVANCE_CUSTOMER, "98765-43210");
  await page.getByRole("button", { name: "Create customer" }).click();
  await expect(page.locator("main form").getByRole("alert")).toHaveText(
    "A customer with this phone number already exists.",
  );
  await expect(page).toHaveURL(`${CUSTOMERS}/new`);
  await page.locator("#customer-phone").fill("91234 56780");
  await choose(page, "#customer-type", "Business");
  advancePath = await saveCustomer(page, ADVANCE_CUSTOMER);

  await insertWalkInCustomer();
  await page.goto(CUSTOMERS);
  await expect(bodyRows(page)).toHaveCount(3);
  await expectCustomerRow(page, CREDIT_CUSTOMER, "₹50,000.00", "₹0.00", "₹0.00");
  await expectCustomerRow(page, ADVANCE_CUSTOMER, "—", "₹0.00", "₹0.00");
  await expect(rowOf(page, WALK_IN)).toContainText("WALK-IN");

  await page.goto(walkInPath);
  await expect(page.getByText("No account: walk-in sales are paid in full")).toBeVisible();
  await expect(page.getByRole("region", { name: "Balance" })).toHaveCount(0);
  await expect(page.locator("main").getByRole("link", { name: "Opening balances" })).toHaveCount(0);
});

test("the owner posts opening balances and cannot choose the walk-in customer", async ({ page }) => {
  await signIn(page, OWNER);
  await page.goto(OPENING);
  await expect(page.getByRole("heading", { name: "Opening balances", level: 1 })).toBeVisible();

  await chooseParty(page, 1, "Supplier", SUPPLIER);
  await expect(entry(page, 1).getByLabel("Balance", { exact: true })).toHaveText("We owe them");
  await entry(page, 1).getByLabel("Amount (₹)").fill("12500");
  await entry(page, 1).getByLabel("As of date").fill(PAYABLE_DATE);

  await page.getByRole("button", { name: "Add row" }).click();
  await chooseOption(page, 2, "Party type", "Customer");
  await expect(entry(page, 2).getByLabel("Balance", { exact: true })).toHaveText("They owe us");

  // The walk-in customer exists and is not offered.
  await entry(page, 2).getByLabel("Customer", { exact: true }).click();
  const search = page.getByPlaceholder("Choose a customer…");
  await search.fill("Walk");
  await expect(page.getByText("No customers found.")).toBeVisible();
  await expect(page.getByRole("option")).toHaveCount(0);
  await search.press("Escape");
  await expect(search).toBeHidden();

  await chooseParty(page, 2, "Customer", CREDIT_CUSTOMER);
  await entry(page, 2).getByLabel("Amount (₹)").fill("3200.50");
  await entry(page, 2).getByLabel("As of date").fill(RECEIVABLE_DATE);

  await page.getByRole("button", { name: "Add row" }).click();
  await chooseParty(page, 3, "Customer", ADVANCE_CUSTOMER);
  await chooseOption(page, 3, "Balance", "Advance they paid");
  await entry(page, 3).getByLabel("Amount (₹)").fill("2000");
  await entry(page, 3).getByLabel("As of date").fill(TODAY);

  await page.getByRole("button", { name: "Post opening balances" }).click();
  const dialog = page.getByRole("dialog", { name: "Post 3 opening balances?" });
  await dialog.getByRole("button", { name: "Post", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Opening balances posted.")).toBeVisible();

  // Columns: party, type, balance, amount, still due, as of, number, notes, status, actions.
  await expect(bodyRows(page)).toHaveCount(3);
  const expected = [
    [SUPPLIER, "Supplier", "Payable", "₹12,500.00", "₹12,500.00", shown(PAYABLE_DATE)],
    [CREDIT_CUSTOMER, "Customer", "Receivable", "₹3,200.50", "₹3,200.50", shown(RECEIVABLE_DATE)],
    [ADVANCE_CUSTOMER, "Customer", "Advance", "₹2,000.00", "—", shown(TODAY)],
  ];
  for (const cells of expected) {
    const row = rowOf(page, cells[0]!).getByRole("cell");
    await expect(row).toHaveText([...cells, /\S/, "—", "Posted", ""]);
  }
  receivableNumber = (await rowOf(page, CREDIT_CUSTOMER).getByRole("cell").nth(6).textContent())!.trim();
});

test("the statements, aging and list columns show the opening balances", async ({ page }) => {
  await signIn(page, OWNER);

  await page.goto(SUPPLIERS);
  await expectSupplierRow(page, "₹12,500.00", "₹12,500.00");
  await page.getByRole("link", { name: SUPPLIER, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${supplierPath}$`));
  await expect(figure(page, "Payable")).toHaveText("₹12,500.00");
  await expect(figure(page, "Overdue")).toHaveText("₹12,500.00");
  await expect(aging(page)).toHaveText(["₹0.00", "₹0.00", "₹0.00", "₹12,500.00"]);
  // The default period is the financial year; the older balance is carried into it.
  await expect(bodyRows(page)).toHaveCount(2);
  await expect(bodyRows(page).first().getByRole("cell")).toHaveText([/\/04\/\d{4}$/, "Opening balance", "₹12,500.00"]);
  await expect(bodyRows(page).nth(1)).toHaveText("No entries in this period.");
  await expect(page.locator("tfoot tr").getByRole("cell")).toHaveText([
    "Closing balance",
    "₹0.00",
    "₹0.00",
    "₹12,500.00",
  ]);

  await page.goto(`${supplierPath}?from=${PAYABLE_DATE}&to=${TODAY}`);
  await expect(bodyRows(page)).toHaveCount(2);
  await expect(bodyRows(page).first().getByRole("cell")).toHaveText([shown(PAYABLE_DATE), "Opening balance", "₹0.00"]);
  await expect(bodyRows(page).nth(1).getByRole("cell")).toHaveText([
    shown(PAYABLE_DATE),
    /^Opening balance \S+$/,
    "",
    "₹12,500.00",
    "₹12,500.00",
  ]);
  // The entry leads to the opening balances page.
  await expect(bodyRows(page).nth(1).getByRole("link")).toHaveAttribute("href", OPENING);

  await page.goto(CUSTOMERS);
  await expectCustomerRow(page, CREDIT_CUSTOMER, "₹50,000.00", "₹3,200.50", "₹3,200.50");
  await expectCustomerRow(page, ADVANCE_CUSTOMER, "—", "-₹2,000.00", "₹0.00");

  await page.goto(`${creditPath}?from=${RECEIVABLE_DATE}&to=${TODAY}`);
  await expect(figure(page, "Receivable")).toHaveText("₹3,200.50");
  await expect(figure(page, "Overdue")).toHaveText("₹3,200.50");
  await expect(aging(page)).toHaveText(["₹0.00", "₹3,200.50", "₹0.00", "₹0.00"]);
  await expect(bodyRows(page)).toHaveCount(2);
  await expect(bodyRows(page).nth(1).getByRole("cell")).toHaveText([
    shown(RECEIVABLE_DATE),
    `Opening balance ${receivableNumber}`,
    "₹3,200.50",
    "",
    "₹3,200.50",
  ]);

  await page.goto(`${advancePath}?from=${TODAY}&to=${TODAY}`);
  await expect(figure(page, "Advance")).toHaveText("₹2,000.00");
  await expect(figure(page, "Overdue")).toHaveText("₹0.00");
  await expect(aging(page)).toHaveCount(0);
  await expect(bodyRows(page)).toHaveCount(2);
  await expect(bodyRows(page).nth(1).getByRole("cell")).toHaveText([
    shown(TODAY),
    /^Opening balance \S+$/,
    "",
    "₹2,000.00",
    "-₹2,000.00",
  ]);
});

test("the owner cancels an opening balance", async ({ page }) => {
  await signIn(page, OWNER);
  await page.goto(OPENING);
  await rowOf(page, CREDIT_CUSTOMER).getByRole("button", { name: "Row actions" }).click();
  await page.getByRole("menuitem", { name: "Cancel balance" }).click();
  const dialog = page.getByRole("dialog", { name: `Cancel the opening balance of ${CREDIT_CUSTOMER}?` });
  await dialog.getByRole("button", { name: "Cancel balance" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Enter a reason.");
  await dialog.locator("#opening-cancel-reason").fill("Wrong amount");
  await dialog.getByRole("button", { name: "Cancel balance" }).click();
  await expect(dialog).toBeHidden();

  const row = rowOf(page, CREDIT_CUSTOMER);
  await expect(row.getByRole("cell")).toHaveText([
    CREDIT_CUSTOMER,
    "Customer",
    "Receivable",
    "₹3,200.50",
    "—",
    shown(RECEIVABLE_DATE),
    receivableNumber,
    "Cancelled: Wrong amount",
    "Cancelled",
    "",
  ]);
  await expect(row.getByRole("button", { name: "Row actions" })).toHaveCount(0);

  await page.goto(CUSTOMERS);
  await expectCustomerRow(page, CREDIT_CUSTOMER, "₹50,000.00", "₹0.00", "₹0.00");

  await page.goto(`${creditPath}?from=${RECEIVABLE_DATE}&to=${TODAY}`);
  await expect(figure(page, "Receivable")).toHaveText("₹0.00");
  await expect(figure(page, "Overdue")).toHaveText("₹0.00");
  await expect(aging(page)).toHaveCount(0);
  await expect(bodyRows(page)).toHaveCount(3);
  await expect(bodyRows(page).nth(2).getByRole("cell")).toHaveText([
    shown(RECEIVABLE_DATE),
    `Opening balance ${receivableNumber} (cancelled)Reversal: Opening balance ${receivableNumber}`,
    "",
    "₹3,200.50",
    "₹0.00",
  ]);
});

test("the cashier views parties and adds a customer, but no supplier or opening balance", async ({ page }) => {
  await signIn(page, CASHIER);

  await page.goto(SUPPLIERS);
  await expectSupplierRow(page, "₹12,500.00", "₹12,500.00");
  await expect(page.getByRole("link", { name: "Add supplier" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Opening balances" })).toHaveCount(0);

  await page.goto(supplierPath);
  await expect(figure(page, "Payable")).toHaveText("₹12,500.00");
  await expect(page.getByRole("link", { name: "Opening balances" })).toHaveCount(0);
  await expect(bodyRows(page).getByRole("link")).toHaveCount(0);
  await openTab(page, "Details");
  await expect(page.locator("#supplier-name")).toBeDisabled();
  await expect(page.getByRole("button", { name: "Save changes" })).toHaveCount(0);

  for (const path of [`${SUPPLIERS}/new`, OPENING]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
  }

  await createCustomer(page, COUNTER_CUSTOMER, "99887 76655");
  await saveCustomer(page, COUNTER_CUSTOMER);
  await page.goto(CUSTOMERS);
  await expect(bodyRows(page)).toHaveCount(4);
  await expectCustomerRow(page, COUNTER_CUSTOMER, "—", "₹0.00", "₹0.00");
  await expectCustomerRow(page, ADVANCE_CUSTOMER, "—", "-₹2,000.00", "₹0.00");
});

test("the party pages fit a phone without horizontal page scroll", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await signIn(page, OWNER);

  const visit = async (path: string, text: string) => {
    await page.goto(path);
    await expect(page.locator("main").getByText(text).filter({ visible: true }).first()).toBeVisible();
    await expectNoPageScroll(page, path);
  };

  await visit(SUPPLIERS, SUPPLIER);
  await visit(CUSTOMERS, CREDIT_CUSTOMER);
  await visit(OPENING, SUPPLIER);
  await visit(walkInPath, "No account");

  for (const [path, later] of [
    [`${supplierPath}?from=${PAYABLE_DATE}&to=${TODAY}`, "Deposits"],
    [`${creditPath}?from=${RECEIVABLE_DATE}&to=${TODAY}`, "Returns"],
    [advancePath, "Receipts"],
  ]) {
    await visit(path!, "Closing balance");
    await openTab(page, later!);
    await expectNoPageScroll(page, `${later} of ${path}`);
    await openTab(page, "Details");
    await expectNoPageScroll(page, `the details of ${path}`);
  }

  await visit(`${SUPPLIERS}/new`, "Payment terms (days)");
  await visit(`${CUSTOMERS}/new`, "Credit (khata)");
  await page.getByLabel("Allow credit").check();
  await expect(page.locator("#customer-credit-limit")).toBeVisible();
  await expectNoPageScroll(page, "a new customer with credit");

  await page.goto(OPENING);
  await chooseParty(page, 1, "Supplier", SUPPLIER);
  await page.getByRole("button", { name: "Add row" }).click();
  await expectNoPageScroll(page, "the opening balance grid with two rows");
});
