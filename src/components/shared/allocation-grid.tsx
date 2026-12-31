"use client";

// An amount allocated to open documents. Controlled: the value is the lines with something typed, in target order.
// Totals and errors come from allocationSummary(), which callers also use to block submitting.
import { useRef, type KeyboardEvent } from "react";
import { DateText } from "@/components/shared/date-text";
import { MoneyInput } from "@/components/shared/form/decimal-inputs";
import { MoneyText } from "@/components/shared/money-text";
import {
  allocationSummary,
  autoAllocate,
  targetKey,
  type AllocationError,
  type AllocationLine,
} from "@/components/shared/money-split";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/core/dates";
import type { OpenTarget, SettlementTargetType } from "@/modules/parties/types";

const DOC_LABELS: Record<SettlementTargetType, string> = {
  purchase_bill: "Purchase bill",
  sale: "Sale",
  opening_balance: "Opening balance",
};

const ERRORS: Record<AllocationError, string> = {
  invalid: "Enter an amount with up to 2 decimals.",
  over_balance: "More than the balance due.",
};

export type AllocationGridProps = {
  /** The amount being allocated (the payment or credit). Blank counts as zero. */
  amount: string;
  /** Open documents, oldest first, as `listOpenTargets` returns them. */
  targets: readonly OpenTarget[];
  value: AllocationLine[];
  onChange: (lines: AllocationLine[]) => void;
  disabled?: boolean;
};

export function AllocationGrid({ amount, targets, value, onChange, disabled }: AllocationGridProps) {
  const root = useRef<HTMLDivElement>(null);
  const { allocated, unallocated, over, errors } = allocationSummary(amount, targets, value);
  const typed = new Map(value.map((line) => [targetKey(line), line.amount]));
  const auto = autoAllocate(amount, targets);

  const update = (key: string, next: string) =>
    onChange(
      targets.flatMap((target) => {
        const id = targetKey(target);
        const current = id === key ? next : (typed.get(id) ?? "");
        return current ? [{ docType: target.docType, docId: target.docId, amount: current }] : [];
      }),
    );

  // Enter goes to the next amount; on the last one it is left to the form.
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter" || event.ctrlKey || event.metaKey) return;
    const inputs = [...(root.current?.querySelectorAll<HTMLInputElement>("input") ?? [])];
    const next = inputs[inputs.indexOf(event.currentTarget) + 1];
    if (!next) return;
    event.preventDefault();
    next.focus();
  };

  return (
    <div ref={root} className="flex flex-col gap-3">
      {targets.length === 0 ? (
        <p className="text-sm text-muted-foreground">No open documents. The amount stays as an advance.</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={disabled || auto.length === 0}
              onClick={() => onChange(auto)}
            >
              Auto (oldest first)
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={disabled || value.length === 0}
              onClick={() => onChange([])}
            >
              Clear
            </Button>
          </div>
          <ul className="divide-y rounded-lg border">
            {targets.map((target) => {
              const key = targetKey(target);
              const label = DOC_LABELS[target.docType];
              const name = target.number ?? `${label} of ${formatDate(target.date)}`;
              const error = errors.get(key);
              const errorId = `allocation-error-${key}`;
              return (
                <li
                  key={key}
                  className="grid grid-cols-2 items-center gap-2 p-2 sm:grid-cols-[minmax(10rem,1fr)_8rem_8rem_10rem]"
                >
                  <div className="col-span-2 flex min-w-0 flex-col sm:col-span-1">
                    <span className="truncate text-sm font-medium">{target.number ?? label}</span>
                    <span className="text-xs text-muted-foreground">
                      {target.number ? `${label} · ` : null}
                      <DateText value={target.date} />
                      {target.dueDate ? (
                        <>
                          {" · due "}
                          <DateText value={target.dueDate} />
                        </>
                      ) : null}
                    </span>
                  </div>
                  <div className="flex flex-col text-sm sm:items-end">
                    <span className="text-xs text-muted-foreground">Total</span>
                    <MoneyText value={target.total} />
                  </div>
                  <div className="flex flex-col items-end text-sm">
                    <span className="text-xs text-muted-foreground">Balance due</span>
                    <MoneyText value={target.balanceDue} className="font-medium" />
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <MoneyInput
                      aria-label={`Amount for ${name}`}
                      aria-invalid={error ? true : undefined}
                      aria-describedby={error ? errorId : undefined}
                      className="text-right tabular-nums"
                      placeholder="0.00"
                      value={typed.get(key) ?? ""}
                      disabled={disabled}
                      onChange={(event) => update(key, event.target.value)}
                      onKeyDown={onKeyDown}
                    />
                    {error ? (
                      <p id={errorId} className="mt-1 text-xs text-destructive">
                        {ERRORS[error]}
                      </p>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <dl aria-live="polite" className="flex flex-wrap justify-end gap-x-4 gap-y-1 text-sm">
        <div className="flex gap-1">
          <dt className="text-muted-foreground">Allocated</dt>
          <dd className="font-medium">
            <MoneyText value={allocated} />
          </dd>
        </div>
        {over.gt(0) ? (
          <div className="flex gap-1 text-destructive">
            <dt>Over the amount by</dt>
            <dd className="font-medium">
              <MoneyText value={over} />
            </dd>
          </div>
        ) : (
          <div className="flex gap-1">
            <dt className="text-muted-foreground">Unallocated (advance)</dt>
            <dd className="font-medium">
              <MoneyText value={unallocated} />
            </dd>
          </div>
        )}
      </dl>
    </div>
  );
}
