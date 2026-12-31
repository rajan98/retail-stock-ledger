import { cn } from "cn";
import { D, formatQty, type DecimalInput } from "@/core/money";

export type QtyTextProps = { value: DecimalInput | null | undefined; unitCode?: string; className?: string };

/** Quantity with up to 3 decimals and its unit, red when negative, `—` when there is no value. */
export function QtyText({ value, unitCode, className }: QtyTextProps) {
  if (value === null || value === undefined) return <span className={className}>—</span>;
  return (
    <span className={cn("tabular-nums", D(value).lessThan(0) && "text-destructive", className)}>
      {formatQty(value, unitCode)}
    </span>
  );
}
