import { cn } from "cn";
import { D, formatMoney, type DecimalInput } from "@/core/money";

export type MoneyTextProps = { value: DecimalInput | null | undefined; className?: string };

/** `₹1,25,998.00`, red when negative, `—` when there is no value. Right-align the containing cell. */
export function MoneyText({ value, className }: MoneyTextProps) {
  if (value === null || value === undefined) return <span className={className}>—</span>;
  return (
    <span className={cn("tabular-nums", D(value).lessThan(0) && "text-destructive", className)}>
      {formatMoney(value)}
    </span>
  );
}
