"use client";

// Business date range with presets (spec 07 §3). Dates are `yyyy-MM-dd` strings; `today` comes from the server in the
// store's time zone, so the browser clock never decides a period.
import { endOfMonth, endOfWeek, format, parseISO, startOfMonth, startOfWeek, subDays } from "date-fns";
import { DateInput } from "@/components/shared/form/decimal-inputs";
import { Button } from "@/components/ui/button";
import { fiscalYearOf } from "@/core/dates";

/** Both ends included; "" is open. */
export type DateRange = { from: string; to: string };

export const DATE_RANGE_PRESETS = ["today", "yesterday", "week", "month", "fy"] as const;
export type DateRangePreset = (typeof DATE_RANGE_PRESETS)[number];

const PRESET_LABELS: Record<DateRangePreset, string> = {
  today: "Today",
  yesterday: "Yesterday",
  week: "This week",
  month: "This month",
  fy: "This FY",
};

const iso = (date: Date) => format(date, "yyyy-MM-dd");

/** The whole period containing `today`; weeks start on Monday, the fiscal year on 1 April. */
export function dateRangeForPreset(preset: DateRangePreset, today: string): DateRange {
  const day = parseISO(today);
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "yesterday": {
      const yesterday = iso(subDays(day, 1));
      return { from: yesterday, to: yesterday };
    }
    case "week":
      return { from: iso(startOfWeek(day, { weekStartsOn: 1 })), to: iso(endOfWeek(day, { weekStartsOn: 1 })) };
    case "month":
      return { from: iso(startOfMonth(day)), to: iso(endOfMonth(day)) };
    case "fy": {
      const start = Number(fiscalYearOf(today).slice(0, 4));
      return { from: `${start}-04-01`, to: `${start + 1}-03-31` };
    }
  }
}

export type DateRangePickerProps = {
  value: DateRange;
  onChange: (range: DateRange) => void;
  /** Today in the store's time zone. */
  today: string;
};

export function DateRangePicker({ value, onChange, today }: DateRangePickerProps) {
  const presets = DATE_RANGE_PRESETS.map((preset) => ({ preset, range: dateRangeForPreset(preset, today) }));
  return (
    <div role="group" aria-label="Date range" className="flex flex-wrap items-center gap-2">
      <DateInput
        aria-label="From date"
        className="w-40"
        value={value.from}
        max={value.to || undefined}
        onChange={(event) => onChange({ ...value, from: event.target.value })}
      />
      <span className="text-sm text-muted-foreground">to</span>
      <DateInput
        aria-label="To date"
        className="w-40"
        value={value.to}
        min={value.from || undefined}
        onChange={(event) => onChange({ ...value, to: event.target.value })}
      />
      <div className="flex flex-wrap gap-1">
        {presets.map(({ preset, range }) => {
          const active = range.from === value.from && range.to === value.to;
          return (
            <Button
              key={preset}
              type="button"
              size="sm"
              variant={active ? "secondary" : "ghost"}
              aria-pressed={active}
              onClick={() => onChange(range)}
            >
              {PRESET_LABELS[preset]}
            </Button>
          );
        })}
        {value.from || value.to ? (
          <Button type="button" size="sm" variant="ghost" onClick={() => onChange({ from: "", to: "" })}>
            All dates
          </Button>
        ) : null}
      </div>
    </div>
  );
}
