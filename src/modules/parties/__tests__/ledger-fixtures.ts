// Shared setup of the party ledger and settlement integration tests. Parties are inserted directly.
import type { RequestContext } from "@/core/context";
import { buildRequestContext } from "@/core/context/tenant";
import { getDb } from "@/core/db";
import { newId } from "@/core/ids";
import { truncateRsl } from "../../../../tests/integration/test-db";
import { createMember, createStore } from "../../tenancy/service";
import { createSuperAdmin, memberInput, setupOrg, storeInput, userContext } from "../../tenancy/__tests__/fixtures";
import { customers, suppliers } from "../schema";
import { openingBalanceSchema } from "../validators";

async function storeContext(orgSlug: string, userId: string, code = "main") {
  const context = await buildRequestContext(userContext(userId), orgSlug, code);
  if (!context) throw new Error("no access");
  return context;
}

/** Two organizations; the first has a second store and a cashier. */
export async function setupLedgerOrgs() {
  await truncateRsl();
  const admin = await createSuperAdmin();
  const a = await setupOrg(admin, "Alpha Paints", "owner-a@example.com", { stores: 2 });
  const b = await setupOrg(admin, "Beta Hardware", "owner-b@example.com");
  await createStore(a.ctx, storeInput("two"));
  const staff = await createMember(a.ctx, memberInput("cashier-a@example.com", "cashier", [a.storeId]));
  return {
    ctx: await storeContext(a.orgSlug, a.owner.userId),
    secondStore: await storeContext(a.orgSlug, a.owner.userId, "two"),
    other: await storeContext(b.orgSlug, b.owner.userId),
    cashier: await storeContext(a.orgSlug, staff.userId),
  };
}

export async function newSupplier(ctx: RequestContext, name = `Supplier ${newId()}`): Promise<string> {
  const [row] = await getDb()
    .insert(suppliers)
    .values({ orgId: ctx.orgId, code: newId(), name })
    .returning({ id: suppliers.id });
  return row!.id;
}

export async function newCustomer(ctx: RequestContext, extra: { isWalkIn?: boolean } = {}): Promise<string> {
  const [row] = await getDb()
    .insert(customers)
    .values({
      orgId: ctx.orgId,
      code: newId(),
      name: extra.isWalkIn ? "Walk-in Customer" : `Customer ${newId()}`,
      isWalkIn: extra.isWalkIn ?? false,
      customerType: extra.isWalkIn ? "walk_in" : "retail",
    })
    .returning({ id: customers.id });
  return row!.id;
}

export const openingRow = (
  partyType: "supplier" | "customer",
  partyId: string,
  asOfDate: string,
  extra: { direction?: "payable" | "receivable" | "advance"; amount?: string; notes?: string } = {},
) =>
  openingBalanceSchema.parse({
    partyType,
    partyId,
    asOfDate,
    direction: partyType === "supplier" ? "payable" : "receivable",
    amount: "1000",
    ...extra,
  });
