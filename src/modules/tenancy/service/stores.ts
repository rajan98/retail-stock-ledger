import "server-only";
import { and, eq, ne, or } from "drizzle-orm";
import { recordAudit } from "@/core/audit";
import { withTransaction, type Tx } from "@/core/db";
import { scopeOrg } from "@/core/db/scope";
import { AppError } from "@/core/errors";
import { stores } from "@/core/tenancy/schema";
import { assertCan, type TenancyActor } from "../access";
import type { StoreActiveInput, StoreCreateInput, StoreUpdateInput } from "../validators";
import { assertWithinLimit, lockOrganization } from "./shared";

async function assertCodeAndPrefixFree(
  tx: Tx,
  actor: TenancyActor,
  input: { code: string; docPrefix: string },
  exceptStoreId?: string,
): Promise<void> {
  const taken = await tx
    .select({ code: stores.code, docPrefix: stores.docPrefix })
    .from(stores)
    .where(
      and(
        scopeOrg(stores, actor),
        or(eq(stores.code, input.code), eq(stores.docPrefix, input.docPrefix)),
        exceptStoreId ? ne(stores.id, exceptStoreId) : undefined,
      ),
    );
  if (taken.some((s) => s.code === input.code)) {
    throw new AppError("CONFLICT", `The store code "${input.code}" is already used.`);
  }
  if (taken.length > 0) {
    throw new AppError("CONFLICT", `The document prefix "${input.docPrefix}" is used by another store.`);
  }
}

async function loadStore(tx: Tx, actor: TenancyActor, storeId: string) {
  const [store] = await tx
    .select()
    .from(stores)
    .where(and(scopeOrg(stores, actor), eq(stores.id, storeId)));
  if (!store) throw new AppError("NOT_FOUND", "Store not found.");
  return store;
}

/** Inserts a store inside `tx`, which must already hold the organization lock. Used by `createOrganization` too. */
export async function addStore(tx: Tx, actor: TenancyActor, input: StoreCreateInput) {
  await assertCodeAndPrefixFree(tx, actor, input);
  await assertWithinLimit(tx, actor.orgId, "stores.max");
  const [store] = await tx
    .insert(stores)
    .values({ ...input, orgId: actor.orgId, createdBy: actor.userId, updatedBy: actor.userId })
    .returning({ id: stores.id, code: stores.code });
  await recordAudit(tx, actor, {
    action: "store.create",
    entityType: "store",
    entityId: store!.id,
    orgId: actor.orgId,
    storeId: store!.id,
    summary: `Created store ${input.name} (${input.code})`,
    after: input,
  });
  return { storeId: store!.id, code: store!.code };
}

/** Creates a store within `stores.max`. */
export async function createStore(actor: TenancyActor, input: StoreCreateInput) {
  assertCan(actor, "org.stores.manage");
  return withTransaction(actor, async (tx) => {
    await lockOrganization(tx, actor.orgId);
    return addStore(tx, actor, input);
  });
}

/** Updates a store's details. GST changes apply to new documents only. */
export async function updateStore(actor: TenancyActor, input: StoreUpdateInput): Promise<void> {
  assertCan(actor, "org.stores.manage");
  const { storeId, ...fields } = input;
  await withTransaction(actor, async (tx) => {
    await lockOrganization(tx, actor.orgId);
    const before = await loadStore(tx, actor, storeId);
    await assertCodeAndPrefixFree(tx, actor, fields, storeId);
    await tx
      .update(stores)
      .set({ ...fields, updatedBy: actor.userId })
      .where(and(scopeOrg(stores, actor), eq(stores.id, storeId)));
    await recordAudit(tx, actor, {
      action: "store.update",
      entityType: "store",
      entityId: storeId,
      orgId: actor.orgId,
      storeId,
      summary: `Updated store ${fields.name} (${fields.code})`,
      before: Object.fromEntries(Object.keys(fields).map((k) => [k, before[k as keyof typeof before]])),
      after: fields,
    });
  });
}

/** Deactivates a store (hidden from the workspace) or reactivates it within `stores.max`. */
export async function setStoreActive(actor: TenancyActor, input: StoreActiveInput): Promise<void> {
  assertCan(actor, "org.stores.manage");
  await withTransaction(actor, async (tx) => {
    await lockOrganization(tx, actor.orgId);
    const store = await loadStore(tx, actor, input.storeId);
    if (store.isActive === input.isActive) return;
    if (input.isActive) await assertWithinLimit(tx, actor.orgId, "stores.max");
    await tx
      .update(stores)
      .set({ isActive: input.isActive, updatedBy: actor.userId })
      .where(and(scopeOrg(stores, actor), eq(stores.id, store.id)));
    await recordAudit(tx, actor, {
      action: input.isActive ? "store.activate" : "store.deactivate",
      entityType: "store",
      entityId: store.id,
      orgId: actor.orgId,
      storeId: store.id,
      summary: `${input.isActive ? "Activated" : "Deactivated"} store ${store.name} (${store.code})`,
      before: { isActive: store.isActive },
      after: { isActive: input.isActive },
    });
  });
}
