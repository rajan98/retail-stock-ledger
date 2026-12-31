import { notFound } from "next/navigation";
import { cache } from "react";
import { z } from "zod";
import { requireSuperAdminPage } from "@/core/context";
import { AppError } from "@/core/errors";
import { getOrganization, platformActor } from "@/modules/tenancy";

/** Super admin check plus the organization of the URL, or 404. Shared by the layout and its pages. */
export const loadOrg = cache(async (orgId: string) => {
  const user = await requireSuperAdminPage();
  if (!z.uuid().safeParse(orgId).success) notFound();
  const actor = platformActor(user, orgId);
  try {
    return { actor, ...(await getOrganization(actor)) };
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
    throw error;
  }
});
