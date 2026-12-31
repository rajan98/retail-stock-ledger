// Server components of the supplier and customer routes: load through the queries and bind the actions.
import "server-only";
import Link from "next/link";
import { parseTableParams } from "@/components/shared/data-table/search-params";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { hasPermission } from "@/core/auth/permissions";
import type { RequestContext } from "@/core/context";
import { hasFeature } from "@/core/entitlements";
import { createCustomerAction, setCustomerActiveAction } from "../../customer-actions";
import { CUSTOMER_SORT_IDS, listCustomers } from "../../queries/customers";
import { listSuppliers, SUPPLIER_SORT_IDS } from "../../queries/suppliers";
import { createSupplierAction, setSupplierActiveAction } from "../../supplier-actions";
import { CUSTOMER_TYPE_LABELS, CUSTOMER_TYPES } from "../../types";
import { CustomerForm } from "./customer-form";
import { CustomersTable } from "./customers-table";
import { SupplierForm } from "./supplier-form";
import { SuppliersTable } from "./suppliers-table";

type SearchParams = Record<string, string | string[] | undefined>;

/** Balances of the listed parties, loaded by the route; parties missing from a map show zero. */
export type PartyFigures = (partyIds: string[]) => Promise<{
  balances: Record<string, string>;
  overdue?: Record<string, string>;
}>;

type ListProps = { context: RequestContext; searchParams: SearchParams; figures?: PartyFigures };

const PAGE_SIZE = 25;

const tenantOf = (context: RequestContext) => ({ orgSlug: context.orgSlug });
const listPath = (context: RequestContext, segment: "suppliers" | "customers") =>
  `/app/${context.orgSlug}/${context.storeCode}/${segment}`;

const STATUS_FILTER = {
  key: "status",
  label: "Status",
  options: [
    { value: "active", label: "Active" },
    { value: "inactive", label: "Inactive" },
  ],
};

const addButton = (path: string, label: string) => (
  <Button asChild>
    <Link href={`${path}/new`}>{label}</Link>
  </Button>
);

/** `suppliers`: the supplier list. */
export async function SuppliersScreen({ context, searchParams, figures }: ListProps) {
  const params = parseTableParams(searchParams, { sortableIds: SUPPLIER_SORT_IDS, filterKeys: ["status"] });
  const { rows, total } = await listSuppliers(context, {
    search: params.search,
    status: params.filters.status,
    sort: params.sort,
    page: params.page,
    pageSize: PAGE_SIZE,
  });
  const amounts = await figures?.(rows.map((row) => row.id));
  const canWrite = hasPermission(context, "supplier.write");
  const path = listPath(context, "suppliers");

  return (
    <>
      <PageHeader title="Suppliers" actions={canWrite ? addButton(path, "Add supplier") : undefined} />
      <SuppliersTable
        rows={rows}
        totalCount={total}
        pageSize={PAGE_SIZE}
        basePath={path}
        filters={[STATUS_FILTER]}
        balances={amounts?.balances}
        overdue={amounts?.overdue}
        onSetActive={canWrite ? setSupplierActiveAction.bind(null, tenantOf(context)) : undefined}
      />
    </>
  );
}

/** `suppliers/new`. The route has checked `supplier.write`. */
export function NewSupplierScreen({ context }: { context: RequestContext }) {
  const path = listPath(context, "suppliers");
  return (
    <>
      <PageHeader title="New supplier" breadcrumbs={[{ label: "Suppliers", href: path }, { label: "New supplier" }]} />
      <SupplierForm listPath={path} onSubmit={createSupplierAction.bind(null, tenantOf(context))} />
    </>
  );
}

/** `customers`: the customer list. */
export async function CustomersScreen({ context, searchParams, figures }: ListProps) {
  const params = parseTableParams(searchParams, { sortableIds: CUSTOMER_SORT_IDS, filterKeys: ["type", "status"] });
  const { rows, total } = await listCustomers(context, {
    search: params.search,
    type: params.filters.type,
    status: params.filters.status,
    sort: params.sort,
    page: params.page,
    pageSize: PAGE_SIZE,
  });
  const amounts = await figures?.(rows.map((row) => row.id));
  const canWrite = hasPermission(context, "customer.write");
  const path = listPath(context, "customers");

  return (
    <>
      <PageHeader title="Customers" actions={canWrite ? addButton(path, "Add customer") : undefined} />
      <CustomersTable
        rows={rows}
        totalCount={total}
        pageSize={PAGE_SIZE}
        basePath={path}
        filters={[
          {
            key: "type",
            label: "Type",
            options: CUSTOMER_TYPES.map((type) => ({ value: type, label: CUSTOMER_TYPE_LABELS[type] })),
          },
          STATUS_FILTER,
        ]}
        balances={amounts?.balances}
        overdue={amounts?.overdue}
        onSetActive={canWrite ? setCustomerActiveAction.bind(null, tenantOf(context)) : undefined}
      />
    </>
  );
}

/** `customers/new`. The route has checked `customer.write`. */
export function NewCustomerScreen({ context }: { context: RequestContext }) {
  const path = listPath(context, "customers");
  return (
    <>
      <PageHeader title="New customer" breadcrumbs={[{ label: "Customers", href: path }, { label: "New customer" }]} />
      <CustomerForm
        listPath={path}
        creditAllowed={hasFeature(context, "sales.customer_credit")}
        onSubmit={createCustomerAction.bind(null, tenantOf(context))}
      />
    </>
  );
}
