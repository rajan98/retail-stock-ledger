// Organization and store preferences (spec 05 §5). Client-safe.
import { z } from "zod";
import { invoiceNumberFormatError } from "@/core/numbering/invoice-format";
import { STORE_PROFILES, storeProfileOverridesSchema } from "./store-profile";

type Definition<S extends z.ZodType = z.ZodType> = {
  /** `org`: organization value only. `store`: store value, then organization value (unless `inherit` is false). */
  scope: "org" | "store";
  inherit: boolean;
  schema: S;
  default: z.output<S>;
  label: string;
};

function define<S extends z.ZodType>(
  scope: "org" | "store",
  schema: S,
  value: z.output<S>,
  label: string,
  inherit = true,
): Definition<S> {
  return { scope, schema, default: value, label, inherit };
}

const int = (min: number, max: number) => z.number().int().min(min).max(max);

export const SETTINGS = {
  "inventory.negative_stock_policy": define("store", z.enum(["block", "warn", "allow"]), "warn", "Negative stock"),
  "inventory.dead_stock_days": define("org", int(1, 3650), 90, "Dead stock after (days)"),
  "catalog.alias_noise_words": define("org", z.array(z.string().max(40)).max(100), [], "Words ignored in item aliases"),
  "store.profile": define("store", z.enum(STORE_PROFILES), "general", "Store profile", false),
  "store.profile_overrides": define("store", storeProfileOverridesSchema, {}, "Profile overrides", false),
  "purchase.rate_deviation_warn_pct": define("org", int(1, 1000), 25, "Warn when purchase rate changes by (%)"),
  "sales.round_off": define("store", z.enum(["nearest_rupee", "none"]), "nearest_rupee", "Invoice round-off"),
  "sales.default_price_includes_tax": define("store", z.boolean(), true, "Selling prices include GST"),
  "sales.max_discount_pct_without_override": define("store", int(0, 100), 10, "Discount allowed without override (%)"),
  "sales.allow_below_min_price": define("store", z.boolean(), false, "Allow selling below minimum price"),
  "sales.thermal_width_mm": define("store", z.union([z.literal(58), z.literal(80)]), 80, "Thermal paper width (mm)"),
  "sales.invoice_number_format": define(
    "store",
    z
      .string()
      .min(1)
      .max(40)
      .superRefine((format, ctx) => {
        const error = invoiceNumberFormatError(format);
        if (error) ctx.addIssue({ code: "custom", message: error });
      }),
    "{prefix}{fy2}-{seq5}",
    "Invoice number format",
  ),
  "sales.share_link_days": define("org", int(1, 365), 30, "Shared invoice link expiry (days)"),
  "expense.cashier_max_amount": define("store", int(0, 10_000_000), 2000, "Cashier expense limit (₹)"),
  "documents.max_backdate_days": define("org", int(0, 3650), 365, "Back-dating limit (days)"),
  "day_closing.lock_on_close": define("store", z.boolean(), true, "Lock the day on closing"),
};

export type SettingKey = keyof typeof SETTINGS;
export type SettingValue<K extends SettingKey> = z.output<(typeof SETTINGS)[K]["schema"]>;
export const SETTING_KEYS = Object.keys(SETTINGS) as SettingKey[];
