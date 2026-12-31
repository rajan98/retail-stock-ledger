import { TZDate } from "@date-fns/tz";
import { format, isValid, parseISO } from "date-fns";

function parseBusinessDate(businessDate: string): [year: string, month: string, day: string] {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(businessDate);
  if (!match || !isValid(parseISO(businessDate))) {
    throw new RangeError("Business date must be a valid yyyy-MM-dd string");
  }
  return [match[1]!, match[2]!, match[3]!];
}

/** Calendar date (yyyy-MM-dd) of an instant in the given IANA time zone. */
export function toBusinessDate(instant: Date, tz: string): string {
  return format(new TZDate(instant.getTime(), tz), "yyyy-MM-dd");
}

/** Today's business date in the store's time zone. */
export function todayInStore(ctx: { storeTimezone: string }): string {
  return toBusinessDate(new Date(), ctx.storeTimezone);
}

/** Indian fiscal year (April to March) of a business date, e.g. `2026-27`. */
export function fiscalYearOf(businessDate: string): string {
  const [year, month] = parseBusinessDate(businessDate);
  const start = Number(month) >= 4 ? Number(year) : Number(year) - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

/** First and last day of the Indian fiscal year containing a business date. */
export function fiscalYearRange(businessDate: string): { from: string; to: string } {
  const start = Number(fiscalYearOf(businessDate).slice(0, 4));
  return { from: `${start}-04-01`, to: `${start + 1}-03-31` };
}

/** Business date as `dd/MM/yyyy`. No time zone conversion. */
export function formatDate(businessDate: string): string {
  const [year, month, day] = parseBusinessDate(businessDate);
  return `${day}/${month}/${year}`;
}

/** Instant as `dd/MM/yyyy, hh:mm a` in the given time zone. */
export function formatDateTime(instant: Date, tz: string): string {
  return format(new TZDate(instant.getTime(), tz), "dd/MM/yyyy, hh:mm a");
}
