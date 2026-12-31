// Decimal fields of input schemas. Values stay strings end to end (golden rule 6). Client-safe.
import { z } from "zod";
import { D } from "./decimal";

type Options = { scale: number; max?: string; label?: string };

const pattern = (scale: number) =>
  scale === 0 ? /^\d+$/ : new RegExp(`^(\\d+(\\.\\d{0,${scale}})?|\\.\\d{1,${scale}})$`);

const check =
  ({ scale, max, label = "value" }: Options) =>
  (value: string, ctx: z.RefinementCtx) => {
    if (!pattern(scale).test(value)) {
      ctx.addIssue({ code: "custom", message: `Enter a ${label} with up to ${scale} decimals` });
    } else if (max !== undefined && D(value).gt(max)) {
      ctx.addIssue({ code: "custom", message: `The ${label} cannot be more than ${max}` });
    }
  };

/** A required non-negative decimal string, e.g. `"12.5"`. */
export const decimalString = (options: Options) => z.string().trim().min(1, "Required").superRefine(check(options));

/** A non-negative decimal string, or null for an empty field. */
export const optionalDecimalString = (options: Options) =>
  z
    .string()
    .trim()
    .nullish()
    .transform((v) => (v ? v : null))
    .superRefine((v, ctx) => {
      if (v !== null) check(options)(v, ctx);
    });

export const MONEY_INPUT = { scale: 2, max: "999999999999.99", label: "amount" } as const;
export const RATE_INPUT = { scale: 6, max: "999999999999.999999", label: "rate" } as const;
export const QTY_INPUT = { scale: 3, max: "99999999999.999", label: "quantity" } as const;
export const PCT_INPUT = { scale: 2, max: "100", label: "percentage" } as const;
export const FACTOR_INPUT = { scale: 6, max: "99999999.999999", label: "factor" } as const;
