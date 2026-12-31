import "server-only";
import { and, eq } from "drizzle-orm";
import { addDays, format, parseISO, subDays } from "date-fns";
import { z } from "zod";
import { hasPermission, type Permission } from "@/core/auth/permissions";
import { formatDate, todayInStore } from "@/core/dates";
import type { Db, Tx } from "@/core/db";
import { scopeStore } from "@/core/db/scope";
import { AppError } from "@/core/errors";
import { getSetting } from "@/core/settings/service";
import { dayClosings } from "./schema";

const isoDate = z.iso.date();

function assertBusinessDate(businessDate: string): void {
  if (!isoDate.safeParse(businessDate).success) throw new AppError("VALIDATION", "Enter a valid date.");
}

/**
 * Throws `PERIOD_LOCKED` when the store's day is closed (and `day_closing.lock_on_close` is on). Call it inside the
 * posting or cancelling transaction: the day row (created `open` if missing) stays share-locked until commit, so a
 * concurrent closing waits for this document, and posts of the same day do not block each other.
 */
export async function assertDateOpen(
  tx: Tx,
  ctx: { orgId: string; storeId: string | null },
  businessDate: string,
): Promise<void> {
  assertBusinessDate(businessDate);
  const where = and(scopeStore(dayClosings, ctx), eq(dayClosings.businessDate, businessDate));
  await tx
    .insert(dayClosings)
    .values({ orgId: ctx.orgId, storeId: ctx.storeId!, businessDate })
    .onConflictDoNothing({ target: [dayClosings.storeId, dayClosings.businessDate] });
  const [day] = await tx.select({ status: dayClosings.status }).from(dayClosings).where(where).for("share");
  if (day?.status !== "closed") return;
  if (!(await getSetting({ db: tx, orgId: ctx.orgId, storeId: ctx.storeId }, "day_closing.lock_on_close"))) return;
  throw new AppError(
    "PERIOD_LOCKED",
    `${formatDate(businessDate)} is closed. An owner or admin must reopen the day first.`,
  );
}

/**
 * Throws `VALIDATION` for a date more than 1 day after today (store time zone), or more than
 * `documents.max_backdate_days` before it without the `documents.backdate` permission.
 */
export async function assertDocDateAllowed(
  ctx: {
    db: Db | Tx;
    orgId: string;
    storeId: string | null;
    storeTimezone: string;
    permissions: ReadonlySet<Permission>;
  },
  businessDate: string,
): Promise<void> {
  assertBusinessDate(businessDate);
  const today = parseISO(todayInStore(ctx));
  if (businessDate > format(addDays(today, 1), "yyyy-MM-dd")) {
    throw new AppError("VALIDATION", "The date cannot be more than 1 day in the future.");
  }
  if (hasPermission(ctx, "documents.backdate")) return;
  const maxDays = await getSetting(ctx, "documents.max_backdate_days");
  if (businessDate < format(subDays(today, maxDays), "yyyy-MM-dd")) {
    throw new AppError(
      "VALIDATION",
      `The date is more than ${maxDays} days old. Ask an owner or admin to enter this document.`,
    );
  }
}
