// Owner PIN and restricted-view grants (spec 11 §2). PINs and hashes are never logged or audited.
import "server-only";
import { and, eq, isNull, sql, type SQL } from "drizzle-orm";
import { recordAudit } from "@/core/audit";
import { hashPin, verifyPinHash } from "@/core/auth/better-auth/pin-hash";
import { findLiveGrant } from "@/core/auth/ledger-access";
import { getAuth } from "@/core/auth/provider";
import { resetRateLimit } from "@/core/auth/rate-limit";
import { ledgerUnlocks, ownerPins } from "@/core/auth/schema";
import { consumePasswordAttempt } from "@/core/auth/sign-in";
import type { RequestContext } from "@/core/context";
import { getDb, withTransaction, type Db, type Tx } from "@/core/db";
import { scopeOrg } from "@/core/db/scope";
import { requireEntitlement } from "@/core/entitlements";
import { AppError } from "@/core/errors";
import { assertSuperAdmin, type PlatformActor } from "./access";
import type { LedgerStatus, LedgerViewInput, OwnerPinInput, UnlockInput } from "./ledger-validators";

/** Grants never slide: they end this long after the PIN was entered. */
export const UNLOCK_MINUTES = 10;

const UNLOCK_FAILED = "Could not unlock. Check your PIN and try again.";
const PIN_NOT_SAVED = "Could not save the PIN. Check your password and current PIN.";

// Both counters use the password limit (5 attempts per 15 minutes, atomic in the database).
const pinAttemptsKey = (orgId: string, userId: string) => `rsl:owner-pin:${orgId}:${userId}`;
const reauthAttemptsKey = (userId: string) => `rsl:owner-pin-reauth:${userId}`;

const ownPin = (ctx: RequestContext) => and(scopeOrg(ownerPins, ctx), eq(ownerPins.userId, ctx.userId));

async function revokeGrants(db: Db | Tx, ...where: SQL[]) {
  return db
    .update(ledgerUnlocks)
    .set({ revokedAt: sql`now()` })
    .where(and(isNull(ledgerUnlocks.revokedAt), ...where))
    .returning({ id: ledgerUnlocks.id });
}

async function auditFailure(ctx: RequestContext, action: "ledger.unlock_failed" | "owner_pin.failed") {
  await recordAudit(ctx.db, ctx, {
    action,
    entityType: "owner_pin",
    entityId: ctx.userId,
    summary:
      action === "ledger.unlock_failed"
        ? `Failed restricted-view unlock by ${ctx.userEmail}`
        : `Failed PIN setup or change by ${ctx.userEmail}`,
  });
}

/** Platform access or an admin role is not enough: only an owner of this organization. */
async function assertOwner(ctx: RequestContext, action: "ledger.unlock_failed" | "owner_pin.failed") {
  if (ctx.role === "owner") return;
  await auditFailure(ctx, action);
  throw new AppError("FORBIDDEN", "Only an owner of the organization can do this.");
}

/** Counts the attempt before checking, so parallel requests cannot exceed the limit. */
async function consumeAttempt(ctx: RequestContext, key: string, action: "ledger.unlock_failed" | "owner_pin.failed") {
  try {
    await consumePasswordAttempt(key);
  } catch (error) {
    await auditFailure(ctx, action);
    throw error;
  }
}

/** Verifies the owner's own PIN and returns the hash it matched. */
async function verifyOwnPin(
  ctx: RequestContext,
  pin: string,
  action: "ledger.unlock_failed" | "owner_pin.failed",
): Promise<string> {
  const key = pinAttemptsKey(ctx.orgId, ctx.userId);
  await consumeAttempt(ctx, key, action);
  const [row] = await ctx.db.select({ pinHash: ownerPins.pinHash }).from(ownerPins).where(ownPin(ctx));
  if (!row || !(await verifyPinHash(row.pinHash, pin))) {
    await auditFailure(ctx, action);
    throw new AppError("FORBIDDEN", action === "ledger.unlock_failed" ? UNLOCK_FAILED : PIN_NOT_SAVED);
  }
  await resetRateLimit(getDb(), key);
  return row.pinHash;
}

/** What the view switcher shows for this request's scope. */
export async function getLedgerStatus(ctx: RequestContext): Promise<LedgerStatus> {
  if (ctx.role !== "owner" || !ctx.entitlements["ledger.internal"]) {
    return { available: false, hasPin: false, view: "authorized", secondsLeft: 0 };
  }
  const [grant, [pin]] = await Promise.all([
    findLiveGrant(ctx),
    ctx.db.select({ id: ownerPins.id }).from(ownerPins).where(ownPin(ctx)),
  ]);
  return {
    available: true,
    hasPin: Boolean(pin),
    view: grant?.view ?? "authorized",
    secondsLeft: grant?.secondsLeft ?? 0,
  };
}

/** Enrols or replaces the signed-in owner's own PIN after asking for the password again. Revokes their grants. */
export async function setOwnerPin(ctx: RequestContext, input: OwnerPinInput): Promise<void> {
  await assertOwner(ctx, "owner_pin.failed");

  const reauthKey = reauthAttemptsKey(ctx.userId);
  await consumeAttempt(ctx, reauthKey, "owner_pin.failed");
  if (!(await getAuth().verifyPassword(ctx.userId, input.password))) {
    await auditFailure(ctx, "owner_pin.failed");
    throw new AppError("FORBIDDEN", PIN_NOT_SAVED);
  }
  await resetRateLimit(getDb(), reauthKey);

  const [existing] = await ctx.db.select({ id: ownerPins.id }).from(ownerPins).where(ownPin(ctx));
  let currentHash: string | null = null;
  if (existing) {
    if (!input.currentPin) {
      await auditFailure(ctx, "owner_pin.failed");
      throw new AppError("FORBIDDEN", PIN_NOT_SAVED);
    }
    currentHash = await verifyOwnPin(ctx, input.currentPin, "owner_pin.failed");
  }
  const pinHash = await hashPin(input.newPin);

  await withTransaction(ctx, async (tx) => {
    // Guarded writes: a concurrent enrol, change or reset makes this one fail.
    const written = currentHash
      ? await tx
          .update(ownerPins)
          .set({ pinHash })
          .where(and(ownPin(ctx), eq(ownerPins.pinHash, currentHash)))
          .returning({ id: ownerPins.id })
      : await tx
          .insert(ownerPins)
          .values({ orgId: ctx.orgId, userId: ctx.userId, pinHash })
          .onConflictDoNothing()
          .returning({ id: ownerPins.id });
    if (written.length === 0) throw new AppError("CONFLICT", "Your PIN changed meanwhile. Try again.");
    await revokeGrants(tx, eq(ledgerUnlocks.orgId, ctx.orgId), eq(ledgerUnlocks.userId, ctx.userId));
    await recordAudit(tx, ctx, {
      action: currentHash ? "owner_pin.change" : "owner_pin.set",
      entityType: "owner_pin",
      entityId: ctx.userId,
      storeId: null,
      summary: `${ctx.userEmail} ${currentHash ? "changed" : "set"} their restricted-view PIN`,
    });
  });
}

/** Removes a forgotten PIN (super admin only, ADR-0013). The owner enrols a new one; grants are revoked. */
export async function clearOwnerPin(actor: PlatformActor, orgId: string, userId: string): Promise<void> {
  assertSuperAdmin(actor);
  await withTransaction(actor, async (tx) => {
    const removed = await tx
      .delete(ownerPins)
      .where(and(scopeOrg(ownerPins, { orgId }), eq(ownerPins.userId, userId)))
      .returning({ id: ownerPins.id });
    if (removed.length === 0) throw new AppError("NOT_FOUND", "This user has no PIN in this organization.");
    await revokeGrants(tx, eq(ledgerUnlocks.orgId, orgId), eq(ledgerUnlocks.userId, userId));
    await resetRateLimit(tx, pinAttemptsKey(orgId, userId));
    await recordAudit(tx, actor, {
      action: "owner_pin.clear",
      entityType: "owner_pin",
      entityId: userId,
      orgId,
      storeId: null,
      summary: "Cleared an owner's restricted-view PIN",
    });
  });
}

/**
 * Unlocks a restricted view for exactly this session, organization and store (or the overview) for
 * `UNLOCK_MINUTES`. Any earlier grant of the session is revoked.
 */
export async function unlockLedger(ctx: RequestContext, input: UnlockInput): Promise<LedgerStatus> {
  await assertOwner(ctx, "ledger.unlock_failed");
  requireEntitlement(ctx, "ledger.internal");
  const pinHash = await verifyOwnPin(ctx, input.pin, "ledger.unlock_failed");

  await withTransaction(ctx, async (tx) => {
    const [current] = await tx.select({ pinHash: ownerPins.pinHash }).from(ownerPins).where(ownPin(ctx)).for("update");
    if (current?.pinHash !== pinHash) throw new AppError("FORBIDDEN", UNLOCK_FAILED);
    await revokeGrants(tx, eq(ledgerUnlocks.sessionId, ctx.sessionId));
    const [grant] = await tx
      .insert(ledgerUnlocks)
      .values({
        orgId: ctx.orgId,
        userId: ctx.userId,
        sessionId: ctx.sessionId,
        storeId: ctx.storeId,
        purpose: "views",
        view: input.view,
        expiresAt: sql`now() + ${UNLOCK_MINUTES}::int * interval '1 minute'`,
      })
      .returning({ id: ledgerUnlocks.id });
    await recordAudit(tx, ctx, {
      action: "ledger.unlock",
      entityType: "ledger_unlock",
      entityId: grant!.id,
      summary: `${ctx.userEmail} unlocked the ${input.view} view (${ctx.storeName ?? "all stores"})`,
    });
  });
  return getLedgerStatus(ctx);
}

/** Changes the view of the live grant of this scope; the expiry stays. */
export async function switchLedgerView(ctx: RequestContext, { view }: LedgerViewInput): Promise<LedgerStatus> {
  const grant = await findLiveGrant(ctx);
  if (!grant) throw new AppError("FORBIDDEN", "Unlock restricted views again.");
  await withTransaction(ctx, async (tx) => {
    await tx
      .update(ledgerUnlocks)
      .set({ view })
      .where(and(eq(ledgerUnlocks.id, grant.id), isNull(ledgerUnlocks.revokedAt)));
    await recordAudit(tx, ctx, {
      action: "ledger.view_change",
      entityType: "ledger_unlock",
      entityId: grant.id,
      summary: `${ctx.userEmail} switched to the ${view} view`,
    });
  });
  return getLedgerStatus(ctx);
}

/** "Lock now": revokes every grant of this session. Always safe, so it needs no role. */
export async function lockLedger(ctx: RequestContext): Promise<void> {
  await withTransaction(ctx, async (tx) => {
    const revoked = await revokeGrants(
      tx,
      eq(ledgerUnlocks.sessionId, ctx.sessionId),
      eq(ledgerUnlocks.userId, ctx.userId),
    );
    if (revoked.length === 0) return;
    await recordAudit(tx, ctx, {
      action: "ledger.lock",
      entityType: "ledger_unlock",
      entityId: revoked[0]!.id,
      summary: `${ctx.userEmail} locked restricted views`,
    });
  });
}
