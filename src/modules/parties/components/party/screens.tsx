// Server components of the supplier and customer pages (`suppliers/[id]`, `customers/[id]`).
import "server-only";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { hasPermission } from "@/core/auth/permissions";
import type { RequestContext } from "@/core/context";
import { fiscalYearOf, todayInStore } from "@/core/dates";
import { getAging } from "../../queries/aging";
import { getPartyBalance } from "../../queries/balances";
import { getCustomer } from "../../queries/customers";
import { getPartyStatement } from "../../queries/statements";
import { getSupplier } from "../../queries/suppliers";
import { CUSTOMER_TYPE_LABELS, type PartyType } from "../../types";
import { CustomerDetailsForm } from "../masters/customer-form";
import { SupplierDetailsForm } from "../masters/supplier-form";
import { BalanceSummary } from "./balance-summary";
import { StatementTable } from "./statement-table";
import { StatementToolbar } from "./statement-toolbar";

type SearchParams = Record<string, string | string[] | undefined>;

type Party = {
  type: PartyType;
  id: string;
  name: string;
  /** Code, phone and similar, shown under the name. */
  facts: (string | null)[];
  isActive: boolean;
  creditLimit?: string | null;
  /** The walk-in customer has no account. */
  hasAccount: boolean;
};

const later = (phase: "Purchasing" | "Sales", labels: string[]) => ({ phase, labels });

/** Tabs filled in by later phases. */
const LATER_TABS = {
  supplier: later("Purchasing", ["Bills", "Payments", "Credit notes", "Returns", "Deposits"]),
  customer: later("Sales", ["Sales", "Receipts", "Returns"]),
};

const LISTS: Record<PartyType, { label: string; segment: string }> = {
  supplier: { label: "Suppliers", segment: "suppliers" },
  customer: { label: "Customers", segment: "customers" },
};

/** Restricted views are named, so partial figures are never read as complete ones (spec 11 §3). */
const viewLabel = (context: RequestContext) =>
  context.entryView === "authorized"
    ? null
    : context.entryView === "internal"
      ? "Internal view only"
      : "Consolidated view";

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** `?from` and `?to`; without them, the current financial year. */
function periodOf(searchParams: SearchParams, today: string) {
  const year = Number(fiscalYearOf(today).slice(0, 4));
  return {
    from: first(searchParams.from) ?? `${year}-04-01`,
    to: first(searchParams.to) ?? `${year + 1}-03-31`,
  };
}

const storePathOf = (context: RequestContext) => `/app/${context.orgSlug}/${context.storeCode}`;

async function Statement({
  context,
  party,
  searchParams,
}: {
  context: RequestContext;
  party: Party;
  searchParams: SearchParams;
}) {
  const today = todayInStore(context);
  const range = periodOf(searchParams, today);
  const statement = await getPartyStatement(context, party.type, party.id, range);
  const canOpenBalances = hasPermission(context, "org.settings.manage");
  const label = viewLabel(context);

  return (
    <div className="flex flex-col gap-3">
      <StatementToolbar range={range} today={today} />
      <div className="hidden print:block">
        <p className="font-semibold">
          {context.orgName} · {context.storeName}
        </p>
        <p>
          Statement of {party.name}
          {statement.from ? (
            <>
              {" "}
              from <DateText value={statement.from} />
            </>
          ) : null}{" "}
          to <DateText value={statement.to ?? today} />
          {label ? ` (${label})` : ""}
        </p>
      </div>
      <StatementTable
        statement={statement}
        documentHref={(entry) =>
          entry.docType === "opening_balance" && canOpenBalances
            ? `${storePathOf(context)}/parties/opening-balances`
            : null
        }
      />
      <p className="text-xs text-muted-foreground">
        {party.type === "supplier" ? "Balance is what we owe." : "Balance is what they owe."} A negative amount is an
        advance.
      </p>
    </div>
  );
}

async function PartyPage({
  context,
  party,
  details,
  searchParams,
}: {
  context: RequestContext;
  party: Party;
  details: ReactNode;
  searchParams: SearchParams;
}) {
  const figures = party.hasAccount
    ? await Promise.all([
        getPartyBalance(context, party.type, party.id),
        getAging(context, party.type, { partyIds: [party.id] }),
      ])
    : null;
  const list = LISTS[party.type];
  const storePath = storePathOf(context);
  const laterTabs = LATER_TABS[party.type];

  return (
    <>
      <PageHeader
        title={party.name}
        description={[...party.facts, context.storeName, viewLabel(context)].filter(Boolean).join(" · ")}
        breadcrumbs={[{ label: list.label, href: `${storePath}/${list.segment}` }, { label: party.name }]}
        actions={
          <>
            {party.isActive ? null : <StatusBadge status="inactive" />}
            {party.hasAccount && hasPermission(context, "org.settings.manage") ? (
              <Button variant="outline" asChild>
                <Link href={`${storePath}/parties/opening-balances`}>Opening balances</Link>
              </Button>
            ) : null}
          </>
        }
      />
      {figures ? (
        <BalanceSummary
          partyType={party.type}
          balance={figures[0]}
          aging={figures[1].totals}
          creditLimit={party.creditLimit}
        />
      ) : null}
      <Tabs defaultValue="statement">
        <div className="overflow-x-auto pb-1 print:hidden">
          <TabsList>
            <TabsTrigger value="statement">Statement</TabsTrigger>
            {laterTabs.labels.map((label) => (
              <TabsTrigger key={label} value={label}>
                {label}
              </TabsTrigger>
            ))}
            <TabsTrigger value="details">Details</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="statement">
          {party.hasAccount ? (
            <Statement context={context} party={party} searchParams={searchParams} />
          ) : (
            <EmptyState title="No account: walk-in sales are paid in full" />
          )}
        </TabsContent>
        {laterTabs.labels.map((label) => (
          <TabsContent key={label} value={label}>
            <EmptyState title={`Available after ${laterTabs.phase}`} />
          </TabsContent>
        ))}
        <TabsContent value="details">{details}</TabsContent>
      </Tabs>
    </>
  );
}

/** `suppliers/[id]`. The route has checked `party.read`. */
export async function SupplierScreen({
  context,
  supplierId,
  searchParams,
}: {
  context: RequestContext;
  supplierId: string;
  searchParams: SearchParams;
}) {
  const supplier = (await getSupplier(context, supplierId)) ?? notFound();
  return (
    <PartyPage
      context={context}
      searchParams={searchParams}
      details={<SupplierDetailsForm supplier={supplier} />}
      party={{
        type: "supplier",
        id: supplier.id,
        name: supplier.name,
        facts: [supplier.code, supplier.phone, supplier.gstin],
        isActive: supplier.isActive,
        hasAccount: true,
      }}
    />
  );
}

/** `customers/[id]`. The route has checked `party.read`. */
export async function CustomerScreen({
  context,
  customerId,
  searchParams,
}: {
  context: RequestContext;
  customerId: string;
  searchParams: SearchParams;
}) {
  const customer = (await getCustomer(context, customerId)) ?? notFound();
  return (
    <PartyPage
      context={context}
      searchParams={searchParams}
      details={<CustomerDetailsForm customer={customer} />}
      party={{
        type: "customer",
        id: customer.id,
        name: customer.name,
        facts: [customer.code, CUSTOMER_TYPE_LABELS[customer.customerType], customer.phone, customer.gstin],
        isActive: customer.isActive,
        creditLimit: customer.creditEnabled ? customer.creditLimit : null,
        hasAccount: !customer.isWalkIn,
      }}
    />
  );
}
