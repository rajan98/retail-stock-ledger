"use server";
// Owner PIN and restricted views. With a `storeCode` the grant is bound to that store, otherwise to the overview.
// All are allowed for suspended organizations: they change what an owner can read, not business data.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { defineAction, type TenantRef } from "@/core/actions";
import type { RequestContext } from "@/core/context";
import { getLedgerStatus, lockLedger, setOwnerPin, switchLedgerView, unlockLedger } from "./ledger-access";
import { ledgerViewSchema, ownerPinSchema, unlockSchema } from "./ledger-validators";

const refresh = (ctx: { orgSlug: string }) => revalidatePath(`/app/${ctx.orgSlug}`, "layout");

/** Runs with a store context when the tenant has a store, so membership and store access are checked for it. */
function scopedAction<S extends z.ZodType, R>(
  input: S,
  handler: (ctx: RequestContext, data: z.output<S>) => Promise<R>,
) {
  // Every member passes `dashboard.view`; the services require the owner role.
  const options = { permission: "dashboard.view" as const, readOnly: true, input, handler };
  const store = defineAction({ ...options, scope: "store" });
  const org = defineAction({ ...options, scope: "org" });
  return (tenant: TenantRef, value: z.input<S>) => (tenant?.storeCode ? store : org)(tenant, value);
}

const status = scopedAction(z.object({}), (ctx) => getLedgerStatus(ctx));

const savePin = scopedAction(ownerPinSchema, async (ctx, input) => {
  await setOwnerPin(ctx, input);
  refresh(ctx);
});

const unlock = scopedAction(unlockSchema, async (ctx, input) => {
  const result = await unlockLedger(ctx, input);
  refresh(ctx);
  return result;
});

const switchView = scopedAction(ledgerViewSchema, async (ctx, input) => {
  const result = await switchLedgerView(ctx, input);
  refresh(ctx);
  return result;
});

const lock = scopedAction(z.object({}), async (ctx) => {
  await lockLedger(ctx);
  refresh(ctx);
});

export async function getLedgerStatusAction(tenant: TenantRef) {
  return status(tenant, {});
}

export async function setOwnerPinAction(tenant: TenantRef, input: z.input<typeof ownerPinSchema>) {
  return savePin(tenant, input);
}

export async function unlockLedgerAction(tenant: TenantRef, input: z.input<typeof unlockSchema>) {
  return unlock(tenant, input);
}

export async function switchLedgerViewAction(tenant: TenantRef, input: z.input<typeof ledgerViewSchema>) {
  return switchView(tenant, input);
}

export async function lockLedgerAction(tenant: TenantRef) {
  return lock(tenant, {});
}
