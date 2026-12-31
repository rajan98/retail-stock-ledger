// Customers, including the single walk-in customer per organization (spec modules/parties-and-ledger §2.2).
import "server-only";
import { and, eq } from "drizzle-orm";
import type { z } from "zod";
import { recordAudit } from "@/core/audit";
import { requirePermission } from "@/core/auth/require-permission";
import type { RequestContext } from "@/core/context";
import { withTransaction, type Tx } from "@/core/db";
import { scopeOrg } from "@/core/db/scope";
import { onUniqueViolation } from "@/core/db/unique";
import { requireEntitlement } from "@/core/entitlements";
import { AppError } from "@/core/errors";
import { D } from "@/core/money";
import { lockOrganization } from "@/core/tenancy/lock";
import type { Customer } from "../queries/customers";
import { customers } from "../schema";
import { WALK_IN_NAME, type CustomerOption } from "../types";
import {
  customerSchema,
  type CustomerInput,
  type CustomerUpdateInput,
  type PartyActiveInput,
  type QuickCustomerInput,
  type walkInUpdateSchema,
} from "../validators";
import { assertVersion, auditPartyChange, nextPartyCode } from "./shared";

export type WalkInUpdateInput = z.output<typeof walkInUpdateSchema>;

/** Not a `CUS-` number, so it never takes part in code numbering. */
const WALK_IN_CODE = "WALK-IN";
const PHONE_TAKEN = { rsl_uq_customers_org_phone: "A customer with this phone number already exists." };
const WALK_IN_LOCKED = "The walk-in customer can only be renamed.";

/** Spaces and hyphens are ignored, so one number cannot be saved twice in different spellings. */
const normalizePhone = (phone: string | null) => phone?.replace(/[ -]/g, "") ?? null;

const customerValues = (input: CustomerInput) => ({
  name: input.name,
  phone: normalizePhone(input.phone),
  altPhone: input.altPhone,
  email: input.email,
  customerType: input.customerType,
  gstin: input.gstin,
  stateCode: input.stateCode,
  address: input.address,
  creditEnabled: input.creditEnabled,
  creditLimit: input.creditEnabled ? input.creditLimit : null,
  notes: input.notes,
});

const sameLimit = (a: string | null, b: string | null) => (a === null || b === null ? a === b : D(a).eq(D(b)));

async function lockCustomer(tx: Tx, ctx: RequestContext, id: string): Promise<Customer> {
  const [row] = await tx
    .select()
    .from(customers)
    .where(and(scopeOrg(customers, ctx), eq(customers.id, id)))
    .for("update");
  if (!row) throw new AppError("NOT_FOUND", "Customer not found.");
  return row;
}

/** Adds a named customer with the next `CUS-0001` code; a phone number is unique per organization. */
export async function createCustomer(ctx: RequestContext, input: CustomerInput): Promise<{ id: string; code: string }> {
  requirePermission(ctx, "customer.write");
  if (input.creditEnabled) requireEntitlement(ctx, "sales.customer_credit");
  return onUniqueViolation(PHONE_TAKEN, () =>
    withTransaction(ctx, async (tx) => {
      await lockOrganization(tx, ctx.orgId);
      const code = await nextPartyCode(tx, customers, ctx.orgId, "CUS");
      const values = customerValues(input);
      const [row] = await tx
        .insert(customers)
        .values({ ...values, code, orgId: ctx.orgId, createdBy: ctx.userId, updatedBy: ctx.userId })
        .returning({ id: customers.id });
      await recordAudit(tx, ctx, {
        action: "customer.create",
        entityType: "customer",
        entityId: row!.id,
        summary: `Created customer ${input.name} (${code})`,
        after: { ...values, code },
      });
      return { id: row!.id, code };
    }),
  );
}

/** Adds a retail customer without credit from the counter, with name and phone only. */
export async function quickAddCustomer(ctx: RequestContext, input: QuickCustomerInput): Promise<CustomerOption> {
  const values = customerSchema.parse({
    name: input.name,
    phone: input.phone,
    customerType: "retail",
    creditEnabled: false,
  });
  const { id } = await createCustomer(ctx, values);
  return {
    id,
    name: values.name,
    phone: normalizePhone(values.phone),
    stateCode: values.stateCode,
    isWalkIn: false,
    creditEnabled: false,
  };
}

/**
 * Updates a named customer. `version` must be the one that was edited, else `CONFLICT`. Turning credit on or changing
 * the limit needs the `sales.customer_credit` entitlement.
 */
export async function updateCustomer(ctx: RequestContext, input: CustomerUpdateInput): Promise<{ version: number }> {
  requirePermission(ctx, "customer.write");
  return onUniqueViolation(PHONE_TAKEN, () =>
    withTransaction(ctx, async (tx) => {
      const before = await lockCustomer(tx, ctx, input.id);
      if (before.isWalkIn) throw new AppError("INVALID_STATE", WALK_IN_LOCKED);
      assertVersion(before, input.version);
      const values = { ...customerValues(input), isActive: input.isActive };
      // Unchanged credit stays editable after the feature is switched off.
      if (values.creditEnabled && (!before.creditEnabled || !sameLimit(before.creditLimit, values.creditLimit))) {
        requireEntitlement(ctx, "sales.customer_credit");
      }
      const version = before.version + 1;
      await tx
        .update(customers)
        .set({ ...values, version, updatedBy: ctx.userId })
        .where(and(scopeOrg(customers, ctx), eq(customers.id, before.id)));
      await auditPartyChange(tx, ctx, "customer", before, values);
      return { version };
    }),
  );
}

/** Deactivates or reactivates a named customer. The walk-in customer stays active. */
export async function setCustomerActive(ctx: RequestContext, input: PartyActiveInput): Promise<void> {
  requirePermission(ctx, "customer.write");
  await withTransaction(ctx, async (tx) => {
    const before = await lockCustomer(tx, ctx, input.id);
    if (before.isWalkIn) throw new AppError("INVALID_STATE", WALK_IN_LOCKED);
    if (before.isActive === input.isActive) return;
    await tx
      .update(customers)
      .set({ isActive: input.isActive, version: before.version + 1, updatedBy: ctx.userId })
      .where(and(scopeOrg(customers, ctx), eq(customers.id, before.id)));
    await auditPartyChange(tx, ctx, "customer", before, { isActive: input.isActive });
  });
}

/**
 * The organization's walk-in customer, inserted on first use (a unique partial index guards concurrent callers).
 * A system record, so callers authorize the operation that needs it; joins an open transaction in `ctx.db`.
 */
export async function getWalkInCustomer(ctx: RequestContext): Promise<Customer> {
  const where = and(scopeOrg(customers, ctx), eq(customers.isWalkIn, true));
  const [existing] = await ctx.db.select().from(customers).where(where);
  if (existing) return existing;
  return withTransaction(ctx, async (tx) => {
    const [created] = await tx
      .insert(customers)
      .values({
        orgId: ctx.orgId,
        code: WALK_IN_CODE,
        name: WALK_IN_NAME,
        customerType: "walk_in",
        isWalkIn: true,
        createdBy: ctx.userId,
        updatedBy: ctx.userId,
      })
      .onConflictDoNothing()
      .returning();
    if (created) {
      await recordAudit(tx, ctx, {
        action: "customer.create",
        entityType: "customer",
        entityId: created.id,
        summary: `Created the walk-in customer`,
        after: { code: created.code, name: created.name },
      });
      return created;
    }
    // Someone else inserted it first; the conflict waited for their commit.
    const [row] = await tx.select().from(customers).where(where);
    return row!;
  });
}

/** Renames the walk-in customer, its only editable field. */
export async function updateWalkInCustomer(
  ctx: RequestContext,
  input: WalkInUpdateInput,
): Promise<{ version: number }> {
  requirePermission(ctx, "customer.write");
  return withTransaction(ctx, async (tx) => {
    const walkIn = await getWalkInCustomer({ ...ctx, db: tx });
    const before = await lockCustomer(tx, ctx, walkIn.id);
    assertVersion(before, input.version);
    const version = before.version + 1;
    await tx
      .update(customers)
      .set({ name: input.name, version, updatedBy: ctx.userId })
      .where(and(scopeOrg(customers, ctx), eq(customers.id, before.id)));
    await auditPartyChange(tx, ctx, "customer", before, { name: input.name });
    return { version };
  });
}
