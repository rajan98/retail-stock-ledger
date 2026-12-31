// Server components of the stock count routes.
import "server-only";
import Link from "next/link";
import { notFound } from "next/navigation";
import { parseTableParams } from "@/components/shared/data-table/search-params";
import { DateText } from "@/components/shared/date-text";
import { AuditTab } from "@/components/shared/document/audit-tab";
import { LedgerEffectsTab } from "@/components/shared/document/ledger-effects-tab";
import { DocumentStatusHeader } from "@/components/shared/document/status-header";
import { MoneyText } from "@/components/shared/money-text";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { listEntityAudit } from "@/core/audit/queries";
import { stripCostFields } from "@/core/auth/cost-visibility";
import { hasPermission } from "@/core/auth/permissions";
import type { RequestContext } from "@/core/context";
import { todayInStore } from "@/core/dates";
import { listBrands, listCategories } from "@/modules/catalog";
import { getCount, listCounts } from "../../queries/counts";
import { listDocumentMovements } from "../../queries/movements";
import { CountActionsBar } from "./count-actions-bar";
import { CountEntry } from "./count-entry";
import { CountReview } from "./count-review";
import { CountsTable } from "./counts-table";
import { NewCountForm } from "./new-count-form";

type SearchParams = Record<string, string | string[] | undefined>;

const PAGE_SIZE = 25;

const tenantOf = (context: RequestContext) => ({ orgSlug: context.orgSlug, storeCode: context.storeCode! });
const countsPathOf = (context: RequestContext) => `/app/${context.orgSlug}/${context.storeCode}/stock/counts`;
const stockPathOf = (context: RequestContext) => `/app/${context.orgSlug}/${context.storeCode}/stock`;

/** The consolidated view is read-only. */
const canWrite = (context: RequestContext) => context.entryView !== "consolidated";

/** `stock/counts`. */
export async function CountsScreen({ context, searchParams }: { context: RequestContext; searchParams: SearchParams }) {
  const params = parseTableParams(searchParams, { filterKeys: ["status"] });
  const { rows, total } = await listCounts(context, {
    status: params.filters.status,
    page: params.page,
    pageSize: PAGE_SIZE,
  });
  const path = countsPathOf(context);
  const canCreate = hasPermission(context, "stock.adjust") && canWrite(context);
  return (
    <>
      <PageHeader
        title="Stock counts"
        breadcrumbs={[{ label: "Stock", href: stockPathOf(context) }, { label: "Stock counts" }]}
        actions={
          canCreate ? (
            <Button asChild>
              <Link href={`${path}/new`}>New count</Link>
            </Button>
          ) : undefined
        }
      />
      <CountsTable rows={rows} totalCount={total} pageSize={PAGE_SIZE} countsPath={path} canCreate={canCreate} />
    </>
  );
}

/** `stock/counts/new`. The route has checked `stock.adjust`. */
export async function NewCountScreen({ context }: { context: RequestContext }) {
  const [categories, brands] = await Promise.all([listCategories(context), listBrands(context)]);
  const path = countsPathOf(context);
  return (
    <>
      <PageHeader
        title="New stock count"
        description="The system quantity of every chosen item is noted when the count starts."
        breadcrumbs={[{ label: "Stock counts", href: path }, { label: "New count" }]}
      />
      <NewCountForm
        tenant={tenantOf(context)}
        countsPath={path}
        today={todayInStore(context)}
        categories={categories.filter((c) => c.isActive).map((c) => ({ value: c.id, label: c.path }))}
        brands={brands.filter((b) => b.isActive).map((b) => ({ value: b.id, label: b.name }))}
      />
    </>
  );
}

/** `stock/counts/[id]`: entry and review while draft; differences and stock effects afterwards. */
export async function CountScreen({ context, id }: { context: RequestContext; id: string }) {
  const count = (await getCount(context, id)) ?? notFound();
  const draft = count.status === "draft";
  const showCost = hasPermission(context, "cost.view");
  const canEnter = draft && hasPermission(context, "stock.count") && canWrite(context);
  const canManage = hasPermission(context, "stock.adjust") && canWrite(context);
  const [audit, movements] = await Promise.all([
    hasPermission(context, "audit.view") ? listEntityAudit(context, "stock_count", count.id) : null,
    draft ? [] : listDocumentMovements(context, "stock_count", count.id),
  ]);
  const path = countsPathOf(context);

  return (
    <>
      <PageHeader
        title="Stock count"
        breadcrumbs={[{ label: "Stock counts", href: path }, { label: count.docNumber ?? "Draft" }]}
        actions={
          canManage ? (
            <CountActionsBar
              tenant={tenantOf(context)}
              id={count.id}
              version={count.version}
              status={count.status}
              countsPath={path}
            />
          ) : undefined
        }
      />
      <DocumentStatusHeader
        title="Stock count"
        number={count.docNumber}
        status={count.status}
        cancelReason={count.cancelReason}
        meta={[
          { label: "Count date", value: <DateText value={count.countDate} /> },
          { label: "Items", value: count.scopeLabel },
          { label: "Counted", value: `${count.countedCount} of ${count.lines.length}` },
          { label: "Differences", value: count.differenceCount },
          ...(showCost ? [{ label: "Value impact", value: <MoneyText value={count.valueImpact} /> }] : []),
          ...(count.notes ? [{ label: "Notes", value: count.notes }] : []),
        ]}
      />
      <Tabs key={count.status} defaultValue={canEnter ? "count" : "differences"} className="mt-4">
        <TabsList>
          {canEnter ? <TabsTrigger value="count">Count</TabsTrigger> : null}
          <TabsTrigger value="differences">{draft ? "Review differences" : "Differences"}</TabsTrigger>
          {draft ? null : <TabsTrigger value="effects">Stock effects</TabsTrigger>}
          {audit ? <TabsTrigger value="history">History</TabsTrigger> : null}
        </TabsList>
        {canEnter ? (
          // Kept mounted so unsaved entries survive a look at the other tabs.
          <TabsContent value="count" forceMount className="data-[state=inactive]:hidden">
            <CountEntry
              tenant={tenantOf(context)}
              countId={count.id}
              lines={count.lines.map(({ lineId, itemName, sku, unitCode, countedQty }) => ({
                lineId,
                itemName,
                sku,
                unitCode,
                countedQty,
              }))}
            />
          </TabsContent>
        ) : null}
        <TabsContent value="differences">
          <CountReview lines={count.lines} showCost={showCost} draft={draft} />
        </TabsContent>
        {draft ? null : (
          <TabsContent value="effects">
            <LedgerEffectsTab movements={stripCostFields(context, movements, ["unitCost", "value", "avgCostAfter"])} />
          </TabsContent>
        )}
        {audit ? (
          <TabsContent value="history">
            <AuditTab entries={audit} timeZone={context.storeTimezone} />
          </TabsContent>
        ) : null}
      </Tabs>
    </>
  );
}
