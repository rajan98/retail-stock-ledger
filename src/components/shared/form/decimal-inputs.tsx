"use client";

import type { ComponentProps } from "react";
import { Input } from "@/components/ui/input";

// Decimal-safe inputs: values stay strings; typing is limited to what the schema accepts.
type Props = Omit<ComponentProps<typeof Input>, "type" | "inputMode">;

function filtered(scale: number, props: Props) {
  const allowed = new RegExp(`^\\d*(\\.\\d{0,${scale}})?$`);
  return {
    ...props,
    type: "text",
    inputMode: "decimal" as const,
    autoComplete: "off",
    onBeforeInput: (event: React.FormEvent<HTMLInputElement> & { data?: string }) => {
      const input = event.currentTarget;
      const data = (event as unknown as InputEvent).data ?? "";
      const next = input.value.slice(0, input.selectionStart ?? 0) + data + input.value.slice(input.selectionEnd ?? 0);
      if (data && !allowed.test(next)) event.preventDefault();
      props.onBeforeInput?.(event as never);
    },
  };
}

export const MoneyInput = (props: Props) => <Input {...filtered(2, props)} />;
export const RateInput = (props: Props) => <Input {...filtered(6, props)} />;
export const QtyInput = (props: Props) => <Input {...filtered(3, props)} />;
export const PercentInput = (props: Props) => <Input {...filtered(2, props)} />;
/** A business date (`yyyy-MM-dd`). */
export const DateInput = (props: Omit<ComponentProps<typeof Input>, "type">) => <Input {...props} type="date" />;
