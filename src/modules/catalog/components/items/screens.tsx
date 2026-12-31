// Server components of the item routes: load through the catalog queries and bind the actions to the store.
import "server-only";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { DataTableFilter } from "@/components/shared/data-table";
import { parseTableParams } from "@/components/shared/data-table/search-params";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { hasPermission } from "@/core/auth/permissions";
import type { RequestContext } from "@/core/context";
import { getSetting } from "@/core/settings";
import type { CatalogColumn } from "@/core/settings/store-profile";
import {
  bulkUpdateStorePricingAction,
  createItemAction,
  removeUnitConversionAction,
  saveUnitConversionAction,
  setItemActiveAction,
  updateItemAction,
  upsertStoreItemAction,
} from "../../item-actions";
import { getItem, getStoreCatalogProfile, ITEM_SORT_IDS, listItems } from "../../queries/items";
import { listBrands, listCategories, listItemGroups, listUnits } from "../../queries/masters";
import { getStoreItem, listPriceHistory } from "../../queries/prices";
import { ItemAliasesPanel } from "../aliases/item-aliases-panel";
import { BulkPricingGrid } from "./bulk-pricing-grid";
import { ItemActiveButton } from "./item-active-button";
import { ItemForm, type ItemFormOptions } from "./item-form";
import { ItemSummary, StorePricingSummary } from "./item-summary";
import { ItemTabs } from "./item-tabs";
import { ItemsTable } from "./items-table";
import { PriceHistoryTable } from "./price-history-table";
import { StorePricingForm } from "./store-pricing-form";
import { UnitConversions } from "./unit-conversions";

type SearchParams = Record<string, string | string[] | undefined>;

const PAGE_SIZE = 25;
const BULK_PAGE_SIZE = 100;

const tenantOf = (context: RequestContext) => ({ orgSlug: context.orgSlug, storeCode: context.storeCode! });
const itemsPath = (context: RequestContext) => `/app/${context.orgSlug}/${context.storeCode}/items`;

async function formOptions(context: RequestContext): Promise<ItemFormOptions> {
  const [brands, categories, groups, units] = await Promise.all([
    listBrands(context),
    listCategories(context),
    listItemGroups(context),
    listUnits(context),
  ]);
  return { brands, categories, groups, units };
}

async function brandAndCategoryFilters(
  context: RequestContext,
  labels: Record<CatalogColumn, string>,
): Promise<DataTableFilter[]> {
  const [brands, categories] = await Promise.all([listBrands(context), listCategories(context)]);
  return [
    { key: "brand", label: labels.brand, options: brands.map((b) => ({ value: b.id, label: b.name })) },
    { key: "category", label: "Category", options: categories.map((c) => ({ value: c.id, label: c.path })) },
  ];
}

/** Stock figures the items route takes from inventory (catalog does not import it). */
export type ItemListStock = {
  /** On hand of the given items, keyed by id; items without tracked stock are absent. */
  onHand: (itemIds: string[]) => Promise<Record<string, string>>;
  /** Items at or below their reorder level, for the low-stock filter. */
  lowStockItemIds: () => Promise<string[]>;
};

/** `items`: the item list. */
export async function ItemsScreen({
  context,
  searchParams,
  stock,
}: {
  context: RequestContext;
  searchParams: SearchParams;
  stock?: ItemListStock;
}) {
  const params = parseTableParams(searchParams, {
    sortableIds: ITEM_SORT_IDS,
    filterKeys: ["brand", "category", "group", "status", "stock"],
  });
  const [profile, lowStockIds] = await Promise.all([
    getStoreCatalogProfile(context),
    stock && params.filters.stock === "low" ? stock.lowStockItemIds() : undefined,
  ]);
  const [{ rows, total }, filters, groups] = await Promise.all([
    listItems(context, {
      search: params.search,
      brandId: params.filters.brand,
      categoryId: params.filters.category,
      groupId: params.filters.group,
      status: params.filters.status,
      itemIds: lowStockIds,
      sort: params.sort,
      page: params.page,
      pageSize: PAGE_SIZE,
    }),
    brandAndCategoryFilters(context, profile.fieldLabels),
    listItemGroups(context),
  ]);
  const onHand = stock ? await stock.onHand(rows.map((row) => row.id)) : undefined;
  const canWrite = hasPermission(context, "catalog.write");
  const path = itemsPath(context);

  return (
    <>
      <PageHeader
        title="Items"
        actions={
          canWrite ? (
            <>
              <Button variant="outline" asChild>
                <Link href={`${path}/bulk-pricing`}>Bulk pricing</Link>
              </Button>
              <Button asChild>
                <Link href={`${path}/new`}>Add item</Link>
              </Button>
            </>
          ) : undefined
        }
      />
      <ItemsTable
        rows={rows}
        totalCount={total}
        pageSize={PAGE_SIZE}
        itemsPath={path}
        columns={profile.columns}
        labels={profile.fieldLabels}
        onHand={onHand}
        filters={[
          ...filters,
          { key: "group", label: "Group", options: groups.map((g) => ({ value: g.id, label: g.name })) },
          {
            key: "status",
            label: "Status",
            options: [
              { value: "active", label: "Active" },
              { value: "inactive", label: "Inactive" },
            ],
          },
          ...(stock ? [{ key: "stock", label: "Stock", options: [{ value: "low", label: "Low stock" }] }] : []),
        ]}
        onSetActive={canWrite ? setItemActiveAction.bind(null, tenantOf(context)) : undefined}
      />
    </>
  );
}

/** `items/new`. The route has checked `catalog.write`. */
export async function NewItemScreen({ context }: { context: RequestContext }) {
  const [options, profile] = await Promise.all([formOptions(context), getStoreCatalogProfile(context)]);
  const path = itemsPath(context);
  return (
    <>
      <PageHeader title="New item" breadcrumbs={[{ label: "Items", href: path }, { label: "New item" }]} />
      <ItemForm
        options={options}
        labels={profile.fieldLabels}
        itemsPath={path}
        onSubmit={createItemAction.bind(null, tenantOf(context))}
      />
    </>
  );
}

/** `items/[itemId]`: Details, Pricing, Units, Aliases and Price history; read-only without `catalog.write`. */
export async function ItemScreen({ context, itemId }: { context: RequestContext; itemId: string }) {
  const item = (await getItem(context, itemId)) ?? notFound();
  const [options, profile, storeItem, history, defaultIncludesTax] = await Promise.all([
    formOptions(context),
    getStoreCatalogProfile(context),
    getStoreItem(context, item.id),
    listPriceHistory(context, item.id),
    getSetting(context, "sales.default_price_includes_tax"),
  ]);
  const canWrite = hasPermission(context, "catalog.write");
  const tenant = tenantOf(context);
  const path = itemsPath(context);

  return (
    <>
      <PageHeader
        title={item.name}
        description={item.sku}
        breadcrumbs={[{ label: "Items", href: path }, { label: item.name }]}
        actions={
          <>
            <StatusBadge status={item.isActive ? "active" : "inactive"} />
            {canWrite ? (
              <ItemActiveButton
                item={{ id: item.id, name: item.name, isActive: item.isActive }}
                onSetActive={setItemActiveAction.bind(null, tenant)}
              />
            ) : null}
          </>
        }
      />
      <ItemTabs
        key={item.id}
        tabs={[
          {
            id: "details",
            label: "Details",
            content: canWrite ? (
              <ItemForm
                // A saved or concurrently changed item restarts the form from the stored values.
                key={item.version}
                item={item}
                options={options}
                labels={profile.fieldLabels}
                itemsPath={path}
                onSubmit={updateItemAction.bind(null, tenant)}
              />
            ) : (
              <ItemSummary
                item={item}
                labels={profile.fieldLabels}
                brandName={options.brands.find((b) => b.id === item.brandId)?.name ?? null}
                categoryPath={options.categories.find((c) => c.id === item.categoryId)?.path ?? null}
                groupName={options.groups.find((g) => g.id === item.itemGroupId)?.name ?? null}
              />
            ),
          },
          {
            id: "pricing",
            label: "Pricing (this store)",
            content: canWrite ? (
              <StorePricingForm
                key={storeItem?.version ?? 0}
                itemId={item.id}
                storeItem={storeItem}
                defaultPriceIncludesTax={defaultIncludesTax}
                onSubmit={upsertStoreItemAction.bind(null, tenant)}
              />
            ) : (
              <StorePricingSummary storeItem={storeItem} />
            ),
          },
          {
            id: "units",
            label: "Units",
            content: (
              <UnitConversions
                item={item}
                units={options.units}
                actions={
                  canWrite
                    ? {
                        save: saveUnitConversionAction.bind(null, tenant),
                        remove: removeUnitConversionAction.bind(null, tenant),
                      }
                    : undefined
                }
              />
            ),
          },
          { id: "aliases", label: "Aliases", content: <ItemAliasesPanel context={context} itemId={item.id} /> },
          {
            id: "history",
            label: "Price history",
            content: <PriceHistoryTable rows={history} timeZone={context.storeTimezone} />,
          },
        ]}
      />
    </>
  );
}

/** `items/bulk-pricing`: active items. The route has checked `catalog.write`. */
export async function BulkPricingScreen({
  context,
  searchParams,
}: {
  context: RequestContext;
  searchParams: SearchParams;
}) {
  const params = parseTableParams(searchParams, { filterKeys: ["brand", "category"] });
  const profile = await getStoreCatalogProfile(context);
  const [{ rows, total }, filters] = await Promise.all([
    listItems(context, {
      search: params.search,
      brandId: params.filters.brand,
      categoryId: params.filters.category,
      status: "active",
      page: params.page,
      pageSize: BULK_PAGE_SIZE,
    }),
    brandAndCategoryFilters(context, profile.fieldLabels),
  ]);
  const path = itemsPath(context);
  return (
    <>
      <PageHeader
        title="Bulk pricing"
        description={`Selling prices and reorder levels of ${context.storeName}.`}
        breadcrumbs={[{ label: "Items", href: path }, { label: "Bulk pricing" }]}
      />
      <BulkPricingGrid
        rows={rows}
        totalCount={total}
        pageSize={BULK_PAGE_SIZE}
        filters={filters}
        labels={profile.fieldLabels}
        onSave={bulkUpdateStorePricingAction.bind(null, tenantOf(context))}
      />
    </>
  );
}
