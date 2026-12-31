// Server component of `parties/opening-balances`.
import "server-only";
import { parseTableParams } from "@/components/shared/data-table/search-params";
import { PageHeader } from "@/components/shared/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import type { RequestContext } from "@/core/context";
import { todayInStore } from "@/core/dates";
import { listOpeningBalances } from "../../queries/opening-balances";
import { PARTY_TYPES } from "../../types";
import { OpeningBalanceForm } from "./opening-balance-form";
import { OpeningBalancesTable } from "./opening-balances-table";

type SearchParams = Record<string, string | string[] | undefined>;

const PAGE_SIZE = 25;

const FILTERS = [
  {
    key: "type",
    label: "Type",
    options: [
      { value: "supplier", label: "Suppliers" },
      { value: "customer", label: "Customers" },
    ],
  },
  {
    key: "status",
    label: "Status",
    options: [
      { value: "posted", label: "Posted" },
      { value: "cancelled", label: "Cancelled" },
    ],
  },
];

/** The entry grid and the store's opening balances. The route has checked `org.settings.manage`. */
export async function OpeningBalancesScreen({
  context,
  searchParams,
}: {
  context: RequestContext;
  searchParams: SearchParams;
}) {
  const params = parseTableParams(searchParams, { filterKeys: ["type", "status"] });
  // At most one posted balance per party and store, so the list is small enough to search and page here.
  const all = await listOpeningBalances(context, {
    partyType: PARTY_TYPES.find((type) => type === params.filters.type),
    includeCancelled: true,
  });
  const term = params.search.toLowerCase();
  const matches = all.filter(
    (row) =>
      (!params.filters.status || row.status === params.filters.status) &&
      (!term || `${row.partyName} ${row.docNumber ?? ""}`.toLowerCase().includes(term)),
  );
  const tenant = { orgSlug: context.orgSlug, storeCode: context.storeCode! };
  const writable = context.entryView !== "consolidated";

  return (
    <>
      <PageHeader
        title="Opening balances"
        description={[
          `What suppliers and customers owed at go-live in ${context.storeName}. One per party.`,
          context.entryView === "internal" ? "You are in the internal view: records here are internal." : null,
        ]
          .filter(Boolean)
          .join(" ")}
      />
      {writable ? (
        <OpeningBalanceForm tenant={tenant} today={todayInStore(context)} />
      ) : (
        <Alert>
          <AlertDescription>The consolidated view is read-only. Switch views to make changes.</AlertDescription>
        </Alert>
      )}
      <h2 className="mt-6 mb-2 font-semibold">Entered balances</h2>
      <OpeningBalancesTable
        rows={matches.slice((params.page - 1) * PAGE_SIZE, params.page * PAGE_SIZE)}
        totalCount={matches.length}
        pageSize={PAGE_SIZE}
        tenant={tenant}
        filters={FILTERS}
        canCancel={writable}
        showClass={context.entryView === "consolidated"}
      />
    </>
  );
}
