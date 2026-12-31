// Code numbering and audit shared by the supplier and customer services.
import "server-only";
import { and, sql } from "drizzle-orm";
import { recordAudit } from "@/core/audit";
import type { RequestContext } from "@/core/context";
import type { Tx } from "@/core/db";
import { scopeOrg } from "@/core/db/scope";
import { AppError } from "@/core/errors";
import { D } from "@/core/money";
import { customers, suppliers } from "../schema";

export const STALE_MESSAGE = "This record was changed by someone else. Reload the page and try again.";

/** Throws `CONFLICT` when the edited version is not the stored one. */
export function assertVersion(row: { version: number }, version: number): void {
  if (row.version !== version) throw new AppError("CONFLICT", STALE_MESSAGE);
}

/** Next `SUP-0001` / `CUS-0001` code of the organization. The organization row must be locked. */
export async function nextPartyCode(
  tx: Tx,
  table: typeof suppliers | typeof customers,
  orgId: string,
  prefix: "SUP" | "CUS",
): Promise<string> {
  const [row] = await tx
    .select({ max: sql<string | null>`max(substring(${table.code} from 5)::bigint)` })
    .from(table)
    .where(and(scopeOrg(table, { orgId }), sql`${table.code} ~ ${`^${prefix}-[0-9]{1,15}$`}`));
  return `${prefix}-${D(row?.max ?? "0")
    .plus(1)
    .toFixed()
    .padStart(4, "0")}`;
}

/** `<entity>.activate` / `.deactivate` when the status changed, otherwise `.update`. */
export async function auditPartyChange(
  tx: Tx,
  ctx: RequestContext,
  entityType: "supplier" | "customer",
  before: Record<string, unknown> & { id: string; isActive: boolean },
  after: Record<string, unknown> & { name?: string; isActive?: boolean },
): Promise<void> {
  const toggled = after.isActive !== undefined && after.isActive !== before.isActive;
  const verb = !toggled ? "update" : after.isActive ? "activate" : "deactivate";
  const past = { update: "Updated", activate: "Activated", deactivate: "Deactivated" }[verb];
  await recordAudit(tx, ctx, {
    action: `${entityType}.${verb}`,
    entityType,
    entityId: before.id,
    summary: `${past} ${entityType} ${after.name ?? String(before.name)}`,
    before: Object.fromEntries(Object.keys(after).map((key) => [key, before[key]])),
    after,
  });
}
