// Suppliers (spec modules/parties-and-ledger §2.1). Org-level; deactivated, never deleted.
import "server-only";
import { and, eq } from "drizzle-orm";
import { recordAudit } from "@/core/audit";
import { requirePermission } from "@/core/auth/require-permission";
import type { RequestContext } from "@/core/context";
import { withTransaction, type Tx } from "@/core/db";
import { scopeOrg } from "@/core/db/scope";
import { onUniqueViolation } from "@/core/db/unique";
import { AppError } from "@/core/errors";
import { lockOrganization } from "@/core/tenancy/lock";
import { suppliers } from "../schema";
import type { SupplierOption } from "../types";
import {
  supplierSchema,
  type PartyActiveInput,
  type QuickSupplierInput,
  type SupplierInput,
  type SupplierUpdateInput,
} from "../validators";
import { assertVersion, auditPartyChange, nextPartyCode } from "./shared";

const SUPPLIER_TAKEN = { rsl_uq_suppliers_org_name: "A supplier with this name already exists." };

const supplierValues = (input: SupplierInput) => ({
  name: input.name,
  contactPerson: input.contactPerson,
  phone: input.phone,
  altPhone: input.altPhone,
  email: input.email,
  gstin: input.gstin,
  pan: input.pan,
  stateCode: input.stateCode,
  address: input.address,
  paymentTermsDays: input.paymentTermsDays,
  leadTimeDays: input.leadTimeDays,
  notes: input.notes,
});

async function lockSupplier(tx: Tx, ctx: RequestContext, id: string) {
  const [row] = await tx
    .select()
    .from(suppliers)
    .where(and(scopeOrg(suppliers, ctx), eq(suppliers.id, id)))
    .for("update");
  if (!row) throw new AppError("NOT_FOUND", "Supplier not found.");
  return row;
}

/** Adds a supplier with the next `SUP-0001` code; names are unique per organization, ignoring case. */
export async function createSupplier(ctx: RequestContext, input: SupplierInput): Promise<{ id: string; code: string }> {
  requirePermission(ctx, "supplier.write");
  return onUniqueViolation(SUPPLIER_TAKEN, () =>
    withTransaction(ctx, async (tx) => {
      await lockOrganization(tx, ctx.orgId);
      const code = await nextPartyCode(tx, suppliers, ctx.orgId, "SUP");
      const values = supplierValues(input);
      const [row] = await tx
        .insert(suppliers)
        .values({ ...values, code, orgId: ctx.orgId, createdBy: ctx.userId, updatedBy: ctx.userId })
        .returning({ id: suppliers.id });
      await recordAudit(tx, ctx, {
        action: "supplier.create",
        entityType: "supplier",
        entityId: row!.id,
        summary: `Created supplier ${input.name} (${code})`,
        after: { ...values, code },
      });
      return { id: row!.id, code };
    }),
  );
}

/** Adds a supplier from a picker, with name and phone only. */
export async function quickAddSupplier(ctx: RequestContext, input: QuickSupplierInput): Promise<SupplierOption> {
  const values = supplierSchema.parse({ name: input.name, phone: input.phone });
  const { id } = await createSupplier(ctx, values);
  return { id, name: values.name, phone: values.phone, stateCode: values.stateCode };
}

/** Updates a supplier. `version` must be the one that was edited, else `CONFLICT`. */
export async function updateSupplier(ctx: RequestContext, input: SupplierUpdateInput): Promise<{ version: number }> {
  requirePermission(ctx, "supplier.write");
  return onUniqueViolation(SUPPLIER_TAKEN, () =>
    withTransaction(ctx, async (tx) => {
      const before = await lockSupplier(tx, ctx, input.id);
      assertVersion(before, input.version);
      const values = { ...supplierValues(input), isActive: input.isActive };
      const version = before.version + 1;
      await tx
        .update(suppliers)
        .set({ ...values, version, updatedBy: ctx.userId })
        .where(and(scopeOrg(suppliers, ctx), eq(suppliers.id, before.id)));
      await auditPartyChange(tx, ctx, "supplier", before, values);
      return { version };
    }),
  );
}

/** Deactivates or reactivates a supplier. */
export async function setSupplierActive(ctx: RequestContext, input: PartyActiveInput): Promise<void> {
  requirePermission(ctx, "supplier.write");
  await withTransaction(ctx, async (tx) => {
    const before = await lockSupplier(tx, ctx, input.id);
    if (before.isActive === input.isActive) return;
    await tx
      .update(suppliers)
      .set({ isActive: input.isActive, version: before.version + 1, updatedBy: ctx.userId })
      .where(and(scopeOrg(suppliers, ctx), eq(suppliers.id, before.id)));
    await auditPartyChange(tx, ctx, "supplier", before, { isActive: input.isActive });
  });
}
