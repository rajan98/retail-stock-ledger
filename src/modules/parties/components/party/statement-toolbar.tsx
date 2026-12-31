"use client";

import { PrinterIcon } from "lucide-react";
import { parseAsString, useQueryStates } from "nuqs";
import { useTransition } from "react";
import { DateRangePicker, type DateRange } from "@/components/shared/date-range-picker";
import { Button } from "@/components/ui/button";

/** Period of the statement (`?from`, `?to`; empty is open) and printing. */
export function StatementToolbar({ range, today }: { range: DateRange; today: string }) {
  const [pending, startTransition] = useTransition();
  const [params, setParams] = useQueryStates(
    { from: parseAsString, to: parseAsString },
    { shallow: false, startTransition },
  );
  const value = { from: params.from ?? range.from, to: params.to ?? range.to };

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
      <DateRangePicker value={value} today={today} onChange={(next) => void setParams(next)} />
      <Button type="button" variant="outline" disabled={pending} onClick={() => window.print()}>
        <PrinterIcon aria-hidden />
        Print
      </Button>
    </div>
  );
}
