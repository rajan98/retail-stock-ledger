// Server components of the stock list and the item stock card.
import "server-only";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { parseTableParams } from "@/components/shared/data-table/search-params";
import { MoneyText } from "@/components/shared/money-text";
import { PageHeader } from "@/components/shared/page-header";
import { QtyText } from "@/components/shared/qty-text";
import { Button } from "@/components/ui/button";
import { hasPermission } from "@/core/auth/permissions";
import type { RequestContext } from "@/core/context";
import { formatRate } from "@/core/money";
import { listBrands, listCategories } from "@/modules/catalog";
import { getItemStockCard, getStockList, STOCK_SORT_IDS } from "../../queries/stock";
import { STOCK_STATUSES } from "../../types";
import { MovementsTable } from "./movements-table";
import { STOCK_STATUS_LABELS, StockStatusBadge } from "./stock-status-badge";
import { StockTable } from "./stock-table";

type SearchParams = Record<string, string | string[] | undefined>;

const PAGE_SIZE = 25;

const storePathOf = (context: RequestContext) => `/app/${context.orgSlug}/${context.storeCode}`;

/** `stock`: every stock item of the store. */
export async function StockListScreen({
  context,
  searchParams,
}: {
  context: RequestContext;
  searchParams: SearchParams;
}) {
  const params = parseTableParams(searchParams, {
    sortableIds: STOCK_SORT_IDS,
    filterKeys: ["status", "brand", "category"],
  });
  const [{ rows, total }, brands, categories] = await Promise.all([
    getStockList(context, {
      search: params.search,
      status: params.filters.status,
      brandId: params.filters.brand,
      categoryId: params.filters.category,
      sort: params.sort,
      page: params.page,
      pageSize: PAGE_SIZE,
    }),
    listBrands(context),
    listCategories(context),
  ]);
  const path = `${storePathOf(context)}/stock`;

  return (
    <>
      <PageHeader
        title="Stock"
        description={`Stock on hand in ${context.storeName}.`}
        actions={
          hasPermission(context, "stock.count") ? (
            <Button variant="outline" asChild>
              <Link href={`${path}/counts`}>Stock counts</Link>
            </Button>
          ) : undefined
        }
      />
      <StockTable
        rows={rows}
        totalCount={total}
        pageSize={PAGE_SIZE}
        stockPath={path}
        showCost={hasPermission(context, "cost.view")}
        filters={[
          {
            key: "status",
            label: "Status",
            options: STOCK_STATUSES.map((status) => ({ value: status, label: STOCK_STATUS_LABELS[status] })),
          },
          { key: "brand", label: "Brand", options: brands.map((b) => ({ value: b.id, label: b.name })) },
          { key: "category", label: "Category", options: categories.map((c) => ({ value: c.id, label: c.path })) },
        ]}
      />
    </>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border p-3">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-lg font-semibold">{children}</dd>
    </div>
  );
}

/** `stock/[itemId]`: the item's stock and movements in this store. */
export async function StockCardScreen({
  context,
  itemId,
  searchParams,
}: {
  context: RequestContext;
  itemId: string;
  searchParams: SearchParams;
}) {
  const params = parseTableParams(searchParams);
  const card = (await getItemStockCard(context, itemId, { page: params.page, pageSize: PAGE_SIZE })) ?? notFound();
  const { item, stock, movements } = card;
  const storePath = storePathOf(context);
  const showCost = hasPermission(context, "cost.view");

  return (
    <>
      <PageHeader
        title={item.name}
        description={item.sku}
        breadcrumbs={[{ label: "Stock", href: `${storePath}/stock` }, { label: item.name }]}
        actions={
          <>
            {item.trackStock ? <StockStatusBadge status={stock.status} /> : null}
            {hasPermission(context, "catalog.read") ? (
              <Button variant="outline" asChild>
                <Link href={`${storePath}/items/${item.id}`}>Item details</Link>
              </Button>
            ) : null}
          </>
        }
      />
      {item.trackStock ? null : (
        <p className="mb-4 text-sm text-muted-foreground">The stock of this item is not tracked.</p>
      )}
      <dl className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Fact label="On hand">
          <QtyText value={stock.qtyOnHand} unitCode={item.baseUnitCode} />
        </Fact>
        <Fact label="Reorder level">
          <QtyText value={stock.reorderLevel} unitCode={item.baseUnitCode} />
        </Fact>
        {showCost ? (
          <>
            <Fact label="Average cost">{stock.avgCost ? formatRate(stock.avgCost) : "—"}</Fact>
            <Fact label="Stock value">
              <MoneyText value={stock.stockValue} />
            </Fact>
          </>
        ) : null}
      </dl>
      <h2 className="mb-2 font-semibold">Movements</h2>
      <MovementsTable
        rows={movements.rows}
        totalCount={movements.total}
        pageSize={PAGE_SIZE}
        storePath={storePath}
        unitCode={item.baseUnitCode}
        showCost={showCost}
      />
    </>
  );
}
