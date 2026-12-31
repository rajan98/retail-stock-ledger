"use server";
import { revalidatePath } from "next/cache";
import { defineAction } from "@/core/actions";
import { settingsUpdateSchema } from "@/modules/tenancy/validators";
import { updatePreferences } from "./service/preferences";

export const updatePreferencesAction = defineAction({
  scope: "org",
  permission: "org.settings.manage",
  input: settingsUpdateSchema,
  handler: async (ctx, input) => {
    await updatePreferences(ctx, input);
    revalidatePath(`/app/${ctx.orgSlug}`, "layout");
  },
});
