"use server";
// Platform console actions. Organization changes reuse the tenancy services with `platformActor`.
// The `…ForOrgAction` functions take the organization id first, so pages can `.bind` it and hand the result to
// the reused tenancy components; all checks happen in the `defineAction` they call.
import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { defineAction } from "@/core/actions";
import {
  clearOwnerPin,
  createMember,
  createOrganization,
  createStore,
  platformActor,
  setMemberPassword,
  setMemberStatus,
  setOrganizationStatus,
  setStoreActive,
  updateEntitlements,
  updateMember,
  updateOrganization,
  updateStore,
} from "@/modules/tenancy";
import {
  entitlementsUpdateSchema,
  memberCreateSchema,
  memberPasswordSchema,
  memberStatusSchema,
  memberUpdateSchema,
  organizationCreateSchema,
  organizationStatusSchema,
  organizationUpdateSchema,
  storeActiveSchema,
  storeCreateSchema,
  storeUpdateSchema,
} from "@/modules/tenancy/validators";
import { setSuperAdmin, setUserPassword, setUserStatus } from "./service";
import { clearOwnerPinSchema, forOrg, superAdminSchema, userPasswordSchema, userStatusSchema } from "./validators";

const refresh = () => revalidatePath("/platform", "layout");

export const createOrganizationAction = defineAction({
  scope: "platform",
  input: organizationCreateSchema,
  handler: async (ctx, input) => {
    const created = await createOrganization(ctx, input);
    refresh();
    return created;
  },
});

const updateOrganizationForOrg = defineAction({
  scope: "platform",
  input: forOrg(organizationUpdateSchema),
  handler: async (ctx, { orgId, ...input }) => {
    await updateOrganization(platformActor(ctx, orgId), input);
    refresh();
  },
});

export async function updateOrganizationForOrgAction(orgId: string, values: z.input<typeof organizationUpdateSchema>) {
  return updateOrganizationForOrg({ ...values, orgId });
}

const setOrganizationStatusForOrg = defineAction({
  scope: "platform",
  input: forOrg(organizationStatusSchema),
  handler: async (ctx, { orgId, ...input }) => {
    await setOrganizationStatus(platformActor(ctx, orgId), input);
    refresh();
  },
});

export async function setOrganizationStatusForOrgAction(
  orgId: string,
  values: z.input<typeof organizationStatusSchema>,
) {
  return setOrganizationStatusForOrg({ ...values, orgId });
}

const updateEntitlementsForOrg = defineAction({
  scope: "platform",
  input: forOrg(entitlementsUpdateSchema),
  handler: async (ctx, { orgId, ...input }) => {
    const result = await updateEntitlements(platformActor(ctx, orgId), input);
    refresh();
    return result;
  },
});

export async function updateEntitlementsForOrgAction(orgId: string, values: z.input<typeof entitlementsUpdateSchema>) {
  return updateEntitlementsForOrg({ ...values, orgId });
}

const createStoreForOrg = defineAction({
  scope: "platform",
  input: forOrg(storeCreateSchema),
  handler: async (ctx, { orgId, ...input }) => {
    const store = await createStore(platformActor(ctx, orgId), input);
    refresh();
    return store;
  },
});

export async function createStoreForOrgAction(orgId: string, values: z.input<typeof storeCreateSchema>) {
  return createStoreForOrg({ ...values, orgId });
}

const updateStoreForOrg = defineAction({
  scope: "platform",
  input: forOrg(storeUpdateSchema),
  handler: async (ctx, { orgId, ...input }) => {
    await updateStore(platformActor(ctx, orgId), input);
    refresh();
  },
});

export async function updateStoreForOrgAction(orgId: string, values: z.input<typeof storeUpdateSchema>) {
  return updateStoreForOrg({ ...values, orgId });
}

const setStoreActiveForOrg = defineAction({
  scope: "platform",
  input: forOrg(storeActiveSchema),
  handler: async (ctx, { orgId, ...input }) => {
    await setStoreActive(platformActor(ctx, orgId), input);
    refresh();
  },
});

export async function setStoreActiveForOrgAction(orgId: string, values: z.input<typeof storeActiveSchema>) {
  return setStoreActiveForOrg({ ...values, orgId });
}

const createMemberForOrg = defineAction({
  scope: "platform",
  input: forOrg(memberCreateSchema),
  handler: async (ctx, { orgId, ...input }) => {
    const member = await createMember(platformActor(ctx, orgId), input);
    refresh();
    return member;
  },
});

export async function createMemberForOrgAction(orgId: string, values: z.input<typeof memberCreateSchema>) {
  return createMemberForOrg({ ...values, orgId });
}

const updateMemberForOrg = defineAction({
  scope: "platform",
  input: forOrg(memberUpdateSchema),
  handler: async (ctx, { orgId, ...input }) => {
    await updateMember(platformActor(ctx, orgId), input);
    refresh();
  },
});

export async function updateMemberForOrgAction(orgId: string, values: z.input<typeof memberUpdateSchema>) {
  return updateMemberForOrg({ ...values, orgId });
}

const setMemberStatusForOrg = defineAction({
  scope: "platform",
  input: forOrg(memberStatusSchema),
  handler: async (ctx, { orgId, ...input }) => {
    await setMemberStatus(platformActor(ctx, orgId), input);
    refresh();
  },
});

export async function setMemberStatusForOrgAction(orgId: string, values: z.input<typeof memberStatusSchema>) {
  return setMemberStatusForOrg({ ...values, orgId });
}

const setMemberPasswordForOrg = defineAction({
  scope: "platform",
  input: forOrg(memberPasswordSchema),
  handler: async (ctx, { orgId, ...input }) => {
    await setMemberPassword(platformActor(ctx, orgId), input);
    refresh();
  },
});

export async function setMemberPasswordForOrgAction(orgId: string, values: z.input<typeof memberPasswordSchema>) {
  return setMemberPasswordForOrg({ ...values, orgId });
}

export const clearOwnerPinAction = defineAction({
  scope: "platform",
  input: clearOwnerPinSchema,
  handler: async (ctx, { orgId, userId }) => {
    await clearOwnerPin(ctx, orgId, userId);
    refresh();
  },
});

export const setUserStatusAction = defineAction({
  scope: "platform",
  input: userStatusSchema,
  handler: async (ctx, input) => {
    await setUserStatus(ctx, input);
    refresh();
  },
});

export const setUserPasswordAction = defineAction({
  scope: "platform",
  input: userPasswordSchema,
  handler: async (ctx, input) => {
    await setUserPassword(ctx, input);
    refresh();
  },
});

export const setSuperAdminAction = defineAction({
  scope: "platform",
  input: superAdminSchema,
  handler: async (ctx, input) => {
    await setSuperAdmin(ctx, input);
    refresh();
  },
});
