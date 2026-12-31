"use client";

// Payments split over several modes. Controlled. Keyboard: Enter goes to the next row (on the last row, adds one while
// something is still due), Ctrl+Delete removes the row. "Credit" is not a mode: what is left due is the caller's.
import { PlusIcon, Trash2Icon } from "lucide-react";
import { useEffect, useId, useRef, type KeyboardEvent } from "react";
import { MoneyInput } from "@/components/shared/form/decimal-inputs";
import { OptionSelect } from "@/components/shared/form/option-select";
import { MoneyText } from "@/components/shared/money-text";
import {
  isBadAmount,
  newPaymentRow,
  parseMoney,
  paymentSummary,
  remainingForRow,
  type PaymentSplitRow,
} from "@/components/shared/money-split";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PAYMENT_MODE_LABELS, PAYMENT_MODES, type PaymentMode } from "@/modules/parties/types";

export type PaymentSplitInputProps = {
  value: PaymentSplitRow[];
  onChange: (rows: PaymentSplitRow[]) => void;
  /** The amount to be paid. With it, the due amount and "Fill remaining" are shown. */
  total?: string | null;
  /** The modes offered; all by default. */
  modes?: readonly PaymentMode[];
  /** What the unpaid rest is called, e.g. "Credit" on a sale. */
  dueLabel?: string;
  disabled?: boolean;
};

export function PaymentSplitInput({
  value,
  onChange,
  total,
  modes = PAYMENT_MODES,
  dueLabel = "Due",
  disabled,
}: PaymentSplitInputProps) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const focusKey = useRef<string | null>(null);
  const { paid, due, over } = paymentSummary(total, value);
  const options = modes.map((mode) => ({ value: mode, label: PAYMENT_MODE_LABELS[mode] }));

  const amountInput = (key: string) => root.current?.querySelector<HTMLInputElement>(`[data-amount="${key}"]`);

  // Focus moves once the caller has rendered the new rows.
  useEffect(() => {
    if (focusKey.current === null) return;
    const target = focusKey.current ? amountInput(focusKey.current) : addButton.current;
    if (!target) return;
    target.focus();
    focusKey.current = null;
  });

  const update = (key: string, patch: Partial<PaymentSplitRow>) =>
    onChange(value.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  const add = () => {
    const unused = modes.find((mode) => !value.some((row) => row.mode === mode));
    const row = newPaymentRow(unused ?? modes[0]);
    focusKey.current = row.key;
    onChange([...value, row]);
  };

  const remove = (index: number) => {
    const rest = value.filter((_, i) => i !== index);
    focusKey.current = rest[Math.max(0, index - 1)]?.key ?? "";
    onChange(rest);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>, index: number) => {
    if (event.key === "Delete" && event.ctrlKey) {
      event.preventDefault();
      remove(index);
      return;
    }
    // Ctrl/Meta+Enter belongs to the surrounding screen (post).
    if (event.key !== "Enter" || event.ctrlKey || event.metaKey) return;
    const next = value[index + 1];
    if (next) {
      event.preventDefault();
      amountInput(next.key)?.focus();
    } else if (due?.gt(0)) {
      event.preventDefault();
      add();
    }
  };

  return (
    <div ref={root} className="flex flex-col gap-3">
      {value.map((row, index) => {
        const rest = total == null ? null : remainingForRow(total, value, row.key);
        const rowId = `${id}-${row.key}`;
        return (
          <div
            key={row.key}
            role="group"
            aria-label={`Payment ${index + 1}`}
            className="grid grid-cols-2 items-end gap-2 rounded-lg border p-2 sm:grid-cols-[10rem_10rem_minmax(8rem,1fr)_auto] sm:border-0 sm:p-0"
          >
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${rowId}-mode`}>Mode</Label>
              <OptionSelect
                id={`${rowId}-mode`}
                value={row.mode}
                onChange={(mode) => update(row.key, { mode: mode as PaymentMode })}
                options={options}
                disabled={disabled}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${rowId}-amount`}>Amount</Label>
              <MoneyInput
                id={`${rowId}-amount`}
                data-amount={row.key}
                className="text-right tabular-nums"
                value={row.amount}
                disabled={disabled}
                aria-invalid={isBadAmount(row.amount) || undefined}
                onChange={(event) => update(row.key, { amount: event.target.value })}
                onKeyDown={(event) => onKeyDown(event, index)}
              />
            </div>
            <div className="col-span-2 flex flex-col gap-1 sm:col-span-1">
              <Label htmlFor={`${rowId}-reference`}>Reference</Label>
              <Input
                id={`${rowId}-reference`}
                value={row.reference}
                disabled={disabled}
                autoComplete="off"
                placeholder="Optional"
                onChange={(event) => update(row.key, { reference: event.target.value })}
                onKeyDown={(event) => onKeyDown(event, index)}
              />
            </div>
            <div className="col-span-2 flex items-center justify-end gap-2 sm:col-span-1">
              {total == null ? null : (
                <Button
                  type="button"
                  variant="outline"
                  disabled={disabled || rest === null || parseMoney(row.amount)?.eq(rest)}
                  onClick={() => update(row.key, { amount: rest ?? row.amount })}
                >
                  Fill remaining
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={disabled}
                aria-label={`Remove payment ${index + 1}`}
                onClick={() => remove(index)}
              >
                <Trash2Icon />
              </Button>
            </div>
          </div>
        );
      })}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button ref={addButton} type="button" variant="outline" disabled={disabled} onClick={add}>
          <PlusIcon data-icon="inline-start" />
          Add payment
        </Button>
        <dl aria-live="polite" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <div className="flex gap-1">
            <dt className="text-muted-foreground">Paid</dt>
            <dd className="font-medium">
              <MoneyText value={paid} />
            </dd>
          </div>
          {over?.gt(0) ? (
            <div className="flex gap-1 text-destructive">
              <dt>Over the total by</dt>
              <dd className="font-medium">
                <MoneyText value={over} />
              </dd>
            </div>
          ) : due ? (
            <div className="flex gap-1">
              <dt className="text-muted-foreground">{dueLabel}</dt>
              <dd className="font-medium">
                <MoneyText value={due} />
              </dd>
            </div>
          ) : null}
        </dl>
      </div>
    </div>
  );
}
