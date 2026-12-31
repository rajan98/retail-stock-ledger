import "server-only";
import { eq } from "drizzle-orm";
import type { Tx } from "@/core/db";
import { AppError } from "@/core/errors";
import { organizations } from "./schema";

/** Locks the organization row, so limit checks and per-organization numbering are serialized. */
export async function lockOrganization(tx: Tx, orgId: string) {
  const [org] = await tx.select().from(organizations).where(eq(organizations.id, orgId)).for("update");
  if (!org) throw new AppError("NOT_FOUND", "Organization not found.");
  return org;
}
