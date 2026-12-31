// The arithmetic of PaymentSplitInput and AllocationGrid (decimal only, client-safe). Amounts stay strings; the
// server validates payments and allocations again.
import { D, decimalString, MONEY_INPUT, sum, type Decimal } from "@/core/money";
import type { OpenTarget, PaymentMode, SettlementTargetType } from "@/modules/parties/types";

const amountSchema = decimalString(MONEY_INPUT);

/** The typed amount, or null when the field is blank or not an amount with up to 2 decimals. */
export function parseMoney(value: string): Decimal | null {
  const parsed = amountSchema.safeParse(value);
  return parsed.success ? D(parsed.data) : null;
}

/** True when something is typed that is not an amount. */
export const isBadAmount = (value: string) => value.trim() !== "" && parseMoney(value) === null;

const amountOrZero = (value: string) => parseMoney(value) ?? D(0);

export type PaymentSplitRow = {
  /** Client row id, stable while editing. */
  key: string;
  mode: PaymentMode;
  amount: string;
  reference: string;
};

let rowSequence = 0;

/** A new payment row with a unique key. */
export function newPaymentRow(mode: PaymentMode = "cash", amount = "", reference = ""): PaymentSplitRow {
  rowSequence += 1;
  return { key: `payment-${rowSequence}`, mode, amount, reference };
}

/** What the rows pay and, for a known total, what is still due or paid in excess (never both). */
export function paymentSummary(total: string | null | undefined, rows: readonly PaymentSplitRow[]) {
  const paid = sum(rows.map((row) => amountOrZero(row.amount)));
  const target = total == null ? null : parseMoney(total);
  const balance = target?.minus(paid) ?? null;
  return {
    paid,
    due: balance === null ? null : balance.gt(0) ? balance : D(0),
    over: balance === null ? null : balance.lt(0) ? balance.negated() : D(0),
    valid: rows.every((row) => !isBadAmount(row.amount)),
  };
}

/** The amount that makes this row pay the rest of the total, or null when nothing is left for it. */
export function remainingForRow(total: string, rows: readonly PaymentSplitRow[], key: string): string | null {
  const target = parseMoney(total);
  if (!target) return null;
  const rest = target.minus(sum(rows.filter((row) => row.key !== key).map((row) => amountOrZero(row.amount))));
  return rest.gt(0) ? rest.toFixed(2) : null;
}

/** An amount settled against one open document. */
export type AllocationLine = { docType: SettlementTargetType; docId: string; amount: string };

/** Identifies a target across document types. */
export const targetKey = (target: { docType: SettlementTargetType; docId: string }) =>
  `${target.docType}:${target.docId}`;

/**
 * Uses up the amount on the targets in the order given (`listOpenTargets` returns them oldest first). Targets that get
 * nothing have no line.
 */
export function autoAllocate(amount: string, targets: readonly OpenTarget[]): AllocationLine[] {
  let remaining = amountOrZero(amount);
  const lines: AllocationLine[] = [];
  for (const target of targets) {
    if (remaining.lte(0)) break;
    const due = D(target.balanceDue);
    if (due.lte(0)) continue;
    const used = due.lt(remaining) ? due : remaining;
    lines.push({ docType: target.docType, docId: target.docId, amount: used.toFixed(2) });
    remaining = remaining.minus(used);
  }
  return lines;
}

export type AllocationError = "invalid" | "over_balance";

/** Totals and errors of the lines that belong to the listed targets; other lines are ignored. */
export function allocationSummary(amount: string, targets: readonly OpenTarget[], lines: readonly AllocationLine[]) {
  const byKey = new Map(lines.map((line) => [targetKey(line), line.amount]));
  const errors = new Map<string, AllocationError>();
  let allocated = D(0);
  for (const target of targets) {
    const key = targetKey(target);
    const typed = byKey.get(key) ?? "";
    if (isBadAmount(typed)) errors.set(key, "invalid");
    const value = amountOrZero(typed);
    if (value.gt(target.balanceDue)) errors.set(key, "over_balance");
    allocated = allocated.plus(value);
  }
  const rest = amountOrZero(amount).minus(allocated);
  const over = rest.lt(0) ? rest.negated() : D(0);
  return {
    allocated,
    /** What stays as an advance. */
    unallocated: rest.gt(0) ? rest : D(0),
    over,
    errors,
    valid: errors.size === 0 && over.isZero(),
  };
}

/** The lines to send to the server: listed targets with an amount of more than 0. */
export function positiveAllocations(
  targets: readonly OpenTarget[],
  lines: readonly AllocationLine[],
): AllocationLine[] {
  const listed = new Set(targets.map(targetKey));
  return lines.filter((line) => listed.has(targetKey(line)) && amountOrZero(line.amount).gt(0));
}
