import { cn } from "cn";
import { formatDate, formatDateTime, toBusinessDate } from "@/core/dates";

export type DateTextProps = { className?: string } & (
  | /** A business date (`yyyy-MM-dd`), shown as is. */ {
      value: string | null | undefined;
      timeZone?: never;
      withTime?: never;
    }
  | /** An instant, shown in `timeZone`. */ { value: Date | null | undefined; timeZone: string; withTime?: boolean }
);

/** `dd/MM/yyyy` or `dd/MM/yyyy, hh:mm a`; `—` when there is no value. */
export function DateText({ value, timeZone, withTime, className }: DateTextProps) {
  if (!value) return <span className={className}>—</span>;
  let text: string;
  if (typeof value === "string") text = formatDate(value);
  else if (withTime) text = formatDateTime(value, timeZone!);
  else text = formatDate(toBusinessDate(value, timeZone!));

  return (
    <time dateTime={typeof value === "string" ? value : value.toISOString()} className={cn("tabular-nums", className)}>
      {text}
    </time>
  );
}
