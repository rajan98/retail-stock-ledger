// The balance header of a party page: payable, receivable or advance, with the aging of open amounts.
import type { ReactNode } from "react";
import { MoneyText } from "@/components/shared/money-text";
import { D } from "@/core/money";
import type { AgingAmounts } from "../../queries/aging";
import { AGING_BUCKETS, type PartyType } from "../../types";

export type BalanceSummaryProps = {
  partyType: PartyType;
  /** As `getPartyBalance`: negative is an advance. */
  balance: string;
  aging: AgingAmounts;
  /** A customer's credit limit, when credit is allowed and limited. */
  creditLimit?: string | null;
};

function Fact({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border p-3">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-lg font-semibold">{children}</dd>
      {hint ? <dd className="text-xs text-muted-foreground">{hint}</dd> : null}
    </div>
  );
}

export function BalanceSummary({ partyType, balance, aging, creditLimit }: BalanceSummaryProps) {
  const value = D(balance);
  const advance = value.lt(0);
  const owed = partyType === "supplier" ? "Payable" : "Receivable";
  const open = D(aging.total);
  // Payments, credits and advances not yet set against a document: open documents add up to more than the balance.
  const unallocated = open.minus(value);
  const overdue = D(aging.overdue);

  return (
    <section aria-label="Balance" className="mb-4 flex flex-col gap-3">
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Fact
          label={advance ? "Advance" : owed}
          hint={advance ? (partyType === "supplier" ? "Paid ahead by us" : "Received from them") : undefined}
        >
          <MoneyText value={value.abs()} />
        </Fact>
        <Fact label="Overdue">
          <MoneyText value={aging.overdue} className={overdue.gt(0) ? "text-destructive" : undefined} />
        </Fact>
        {open.gt(0) && unallocated.gt(0) ? (
          <Fact label="Unallocated credit" hint="Not yet set against a document">
            <MoneyText value={unallocated} />
          </Fact>
        ) : null}
        {creditLimit ? (
          <Fact label="Credit limit">
            <MoneyText value={creditLimit} />
          </Fact>
        ) : null}
      </dl>
      {open.gt(0) ? (
        <dl aria-label="Aging of open amounts" className="flex flex-wrap gap-2 text-sm">
          {AGING_BUCKETS.map((bucket) => (
            <div key={bucket} className="flex gap-2 rounded-full border px-3 py-1">
              <dt className="text-muted-foreground">{bucket} days</dt>
              <dd className="font-medium">
                <MoneyText value={aging.buckets[bucket]} />
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
    </section>
  );
}
