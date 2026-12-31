"use server";
// Organization self-service actions, called as `action({ orgSlug }, input)`. Platform actions live in platform-admin.
import { revalidatePath } from "next/cache";
import { defineAction } from "@/core/actions";
import { createMember, setMemberPassword, setMemberStatus, updateMember } from "./service/members";
import { updateOrganization } from "./service/organizations";
import { updateSettings } from "./service/settings";
import { createStore, setStoreActive, updateStore } from "./service/stores";
import {
  memberCreateSchema,
  memberPasswordSchema,
  memberStatusSchema,
  memberUpdateSchema,
  organizationUpdateSchema,
  settingsUpdateSchema,
  storeActiveSchema,
  storeCreateSchema,
  storeUpdateSchema,
} from "./validators";

// Org name, stores and access show in the shell (top bar, store switcher), so the whole org layout refreshes.
const refresh = (ctx: { orgSlug: string }) => revalidatePath(`/app/${ctx.orgSlug}`, "layout");

export const updateOrganizationAction = defineAction({
  scope: "org",
  permission: "org.settings.manage",
  input: organizationUpdateSchema,
  handler: async (ctx, input) => {
    await updateOrganization(ctx, input);
    refresh(ctx);
  },
});

export const createStoreAction = defineAction({
  scope: "org",
  permission: "org.stores.manage",
  input: storeCreateSchema,
  handler: async (ctx, input) => {
    const store = await createStore(ctx, input);
    refresh(ctx);
    return store;
  },
});

export const updateStoreAction = defineAction({
  scope: "org",
  permission: "org.stores.manage",
  input: storeUpdateSchema,
  handler: async (ctx, input) => {
    await updateStore(ctx, input);
    refresh(ctx);
  },
});

export const setStoreActiveAction = defineAction({
  scope: "org",
  permission: "org.stores.manage",
  input: storeActiveSchema,
  handler: async (ctx, input) => {
    await setStoreActive(ctx, input);
    refresh(ctx);
  },
});

export const createMemberAction = defineAction({
  scope: "org",
  permission: "org.users.manage",
  input: memberCreateSchema,
  handler: async (ctx, input) => {
    const member = await createMember(ctx, input);
    refresh(ctx);
    return member;
  },
});

export const updateMemberAction = defineAction({
  scope: "org",
  permission: "org.users.manage",
  input: memberUpdateSchema,
  handler: async (ctx, input) => {
    await updateMember(ctx, input);
    refresh(ctx);
  },
});

export const setMemberStatusAction = defineAction({
  scope: "org",
  permission: "org.users.manage",
  input: memberStatusSchema,
  handler: async (ctx, input) => {
    await setMemberStatus(ctx, input);
    refresh(ctx);
  },
});

export const setMemberPasswordAction = defineAction({
  scope: "org",
  permission: "org.users.manage",
  input: memberPasswordSchema,
  handler: async (ctx, input) => {
    await setMemberPassword(ctx, input);
    refresh(ctx);
  },
});

export const updateSettingsAction = defineAction({
  scope: "org",
  permission: "org.settings.manage",
  input: settingsUpdateSchema,
  handler: async (ctx, input) => {
    await updateSettings(ctx, input);
    refresh(ctx);
  },
});
