// Party opening balances (spec modules/parties-and-ledger §2.4): entered and posted at once, one per party and store;
// cancelled with reversal entries. A payable or receivable is an open settlement target.
import "server-only";
import { and, inArray, ne } from "drizzle-orm";
import { recordAudit } from "@/core/audit";
import { requireLedgerAccess } from "@/core/auth/ledger-access";
import { requirePermission } from "@/core/auth/require-permission";
import type { RequestContext } from "@/core/context";
import { withTransaction } from "@/core/db";
import { scopeStore } from "@/core/db/scope";
import { onUniqueViolation } from "@/core/db/unique";
import { assertTransition, DOC_TYPE_LABELS, entryClassFor } from "@/core/documents";
import { assertDocumentVersion, lockStoreDocument, updateStoreDocument } from "@/core/documents/store-document";
import { AppError } from "@/core/errors";
import { nextDocumentNumber } from "@/core/numbering";
import { assertDateOpen, assertDocDateAllowed } from "@/core/period-lock";
import { partyKey, postPartyLedger, requireLedgerParties, reversePartyLedgerForDocument } from "../ledger";
import { openingBalances } from "../schema";
import { hasActiveSettlements, lockSettlementSource } from "../settlements";
import type { OpeningDirection, PartyType } from "../types";
import type { OpeningBalanceInput } from "../validators";

export type OpeningBalanceRef = { id: string; version: number };

export type PostedOpeningBalance = OpeningBalanceRef & { number: string; partyType: PartyType; partyId: string };

const ENTITY = "opening_balance";
const DOC_TYPE = "opening_balance";

/** Permission, store and writable view, checked by every mutation. */
function authorizeWrite(ctx: RequestContext) {
  requirePermission(ctx, "org.settings.manage");
  if (!ctx.storeId) throw new AppError("INTERNAL", "Opening balances need a store context");
  return { storeId: ctx.storeId, entryVisibility: entryClassFor(ctx) };
}

/** What we owe (supplier payable, customer advance) is a credit; what is owed to us is a debit (spec 02 §5). */
function ledgerSide(partyType: PartyType, direction: OpeningDirection): "debit" | "credit" {
  return (partyType === "supplier") === (direction !== "advance") ? "credit" : "debit";
}

/** Saves and posts the opening balances of the current store, all or none, in the given order. */
export async function saveAndPostOpeningBalances(
  ctx: RequestContext,
  rows: readonly OpeningBalanceInput[],
): Promise<PostedOpeningBalance[]> {
  const { storeId, entryVisibility } = authorizeWrite(ctx);
  if (rows.length === 0) return [];
  const duplicate = "Another opening balance of one of these parties was saved meanwhile. Reload and try again.";
  return onUniqueViolation({ rsl_uq_party_opening_balances_party: duplicate }, () =>
    withTransaction(ctx, async (tx) => {
      await requireLedgerAccess(tx, ctx, entryVisibility);
      // Sorted, so two batches lock the day rows in the same order.
      for (const date of [...new Set(rows.map((r) => r.asOfDate))].sort()) {
        await assertDocDateAllowed({ ...ctx, db: tx }, date);
        await assertDateOpen(tx, ctx, date);
      }
      const names = await requireLedgerParties(tx, ctx, rows);

      const entered = new Set<string>();
      for (const row of rows) {
        const key = partyKey(row);
        if (entered.has(key)) {
          throw new AppError("VALIDATION", `Enter only one opening balance for ${names.get(key)}.`);
        }
        entered.add(key);
      }
      const existing = await tx
        .select({
          partyType: openingBalances.partyType,
          partyId: openingBalances.partyId,
          entryVisibility: openingBalances.entryVisibility,
        })
        .from(openingBalances)
        .where(
          and(
            scopeStore(openingBalances, ctx),
            ne(openingBalances.status, "cancelled"),
            inArray(
              openingBalances.partyId,
              rows.map((r) => r.partyId.toLowerCase()),
            ),
          ),
        );
      for (const found of existing) {
        const key = partyKey(found);
        if (!entered.has(key)) continue;
        // A balance of the other class is not disclosed.
        if (found.entryVisibility !== "authorized" && found.entryVisibility !== entryVisibility) {
          throw new AppError("VALIDATION", `The opening balance of ${names.get(key)} could not be saved.`);
        }
        throw new AppError(
          "CONFLICT",
          `${names.get(key)} already has an opening balance. Cancel it before entering a new one.`,
        );
      }

      const posted: PostedOpeningBalance[] = [];
      for (const row of rows) {
        const partyId = row.partyId.toLowerCase();
        const name = names.get(partyKey(row))!;
        const advance = row.direction === "advance";
        const number = await nextDocumentNumber(tx, ctx, DOC_TYPE, row.asOfDate);
        const [saved] = await tx
          .insert(openingBalances)
          .values({
            orgId: ctx.orgId,
            storeId,
            partyType: row.partyType,
            partyId,
            status: "posted",
            docNumber: number,
            postedAt: new Date(),
            postedBy: ctx.userId,
            asOfDate: row.asOfDate,
            direction: row.direction,
            amount: row.amount,
            // An advance is never settled against, so nothing is due on it.
            balanceDue: advance ? "0" : row.amount,
            paymentStatus: advance ? "paid" : "unpaid",
            notes: row.notes,
            entryVisibility,
            createdBy: ctx.userId,
            updatedBy: ctx.userId,
          })
          .returning({ id: openingBalances.id, version: openingBalances.version });
        const side = ledgerSide(row.partyType, row.direction);
        await postPartyLedger(
          tx,
          ctx,
          [{ partyType: row.partyType, partyId, [side]: row.amount, narration: `Opening balance ${number}` }],
          { docType: DOC_TYPE, docId: saved!.id, entryDate: row.asOfDate, entryVisibility },
        );
        await recordAudit(tx, ctx, {
          action: "opening_balance.post",
          entityType: ENTITY,
          entityId: saved!.id,
          summary: `Posted opening balance ${number} of ${name}`,
          after: {
            docNumber: number,
            partyType: row.partyType,
            partyId,
            asOfDate: row.asOfDate,
            direction: row.direction,
            amount: row.amount,
            notes: row.notes,
          },
          entryVisibility,
        });
        posted.push({ ...saved!, number, partyType: row.partyType, partyId });
      }
      return posted;
    }),
  );
}

/** Cancels a posted opening balance with reversal entries; blocked while payments are allocated to or from it. */
export async function cancelOpeningBalance(
  ctx: RequestContext,
  input: OpeningBalanceRef & { reason: string },
): Promise<void> {
  authorizeWrite(ctx);
  await withTransaction(ctx, async (tx) => {
    const current = await lockStoreDocument(tx, openingBalances, ctx, input.id, DOC_TYPE_LABELS.opening_balance);
    assertTransition(current.status, "cancelled", DOC_TYPE_LABELS.opening_balance);
    assertDocumentVersion(current, input.version);
    await requireLedgerAccess(tx, ctx, current.entryVisibility);
    await assertDateOpen(tx, ctx, current.asOfDate);
    // An advance can be a settlement source.
    await lockSettlementSource(tx, DOC_TYPE, current.id);
    if (await hasActiveSettlements(tx, ctx, DOC_TYPE, current.id)) {
      throw new AppError(
        "INVALID_STATE",
        "Payments are allocated to this opening balance. Remove those allocations first.",
      );
    }
    await reversePartyLedgerForDocument(tx, ctx, DOC_TYPE, current.id);
    await updateStoreDocument(tx, openingBalances, ctx, current, {
      status: "cancelled",
      cancelledAt: new Date(),
      cancelledBy: ctx.userId,
      cancelReason: input.reason,
    });
    await recordAudit(tx, ctx, {
      action: "opening_balance.cancel",
      entityType: ENTITY,
      entityId: current.id,
      summary: `Cancelled opening balance ${current.docNumber}: ${input.reason}`,
      entryVisibility: current.entryVisibility,
    });
  });
}
