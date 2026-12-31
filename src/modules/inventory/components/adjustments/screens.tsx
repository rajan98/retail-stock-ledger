// Server components of the adjustment and opening stock routes. The routes check `stock.read` / `stock.adjust`.
import "server-only";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AuditTab } from "@/components/shared/document/audit-tab";
import { LedgerEffectsTab } from "@/components/shared/document/ledger-effects-tab";
import { DocumentStatusHeader } from "@/components/shared/document/status-header";
import { parseTableParams } from "@/components/shared/data-table/search-params";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { MoneyText } from "@/components/shared/money-text";
import { PageHeader } from "@/components/shared/page-header";
import { QtyText } from "@/components/shared/qty-text";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { listEntityAudit } from "@/core/audit/queries";
import { stripCostFields } from "@/core/auth/cost-visibility";
import { hasPermission } from "@/core/auth/permissions";
import type { RequestContext } from "@/core/context";
import { todayInStore } from "@/core/dates";
import { D, formatRate } from "@/core/money";
import {
  ADJUSTMENT_SORT_IDS,
  getAdjustment,
  listAdjustments,
  listItemUnitOptions,
  type AdjustmentDetail,
} from "../../queries/adjustments";
import { listDocumentMovements, type StockMovementRow } from "../../queries/movements";
import { ADJUSTMENT_REASON_LABELS } from "../../types";
import { AdjustmentActions } from "./adjustment-actions-bar";
import { AdjustmentForm, type AdjustmentFormValues } from "./adjustment-form";
import { AdjustmentsTable } from "./adjustments-table";

type SearchParams = Record<string, string | string[] | undefined>;

const PAGE_SIZE = 25;

const tenantOf = (context: RequestContext) => ({ orgSlug: context.orgSlug, storeCode: context.storeCode! });
const stockPath = (context: RequestContext) => `/app/${context.orgSlug}/${context.storeCode}/stock`;
const listPath = (context: RequestContext) => `${stockPath(context)}/adjustments`;

/** The consolidated view and roles without `stock.adjust` only read. */
const canAdjust = (context: RequestContext) =>
  hasPermission(context, "stock.adjust") && context.entryView !== "consolidated";

/** Restricted views label what they create and show (spec 11 §3). */
const viewNote = (context: RequestContext) =>
  context.entryView === "authorized" ? undefined : "You are in the internal view: records here are internal.";

const ReadOnlyView = () => (
  <EmptyState title="This view is read-only" description="Switch to the authorized or internal view to make changes." />
);

/** `stock/adjustments`: the adjustment list. */
export async function AdjustmentsScreen({
  context,
  searchParams,
}: {
  context: RequestContext;
  searchParams: SearchParams;
}) {
  const params = parseTableParams(searchParams, {
    sortableIds: ADJUSTMENT_SORT_IDS,
    filterKeys: ["status", "reason", "from", "to"],
  });
  const { rows, total } = await listAdjustments(context, {
    search: params.search,
    ...params.filters,
    sort: params.sort,
    page: params.page,
    pageSize: PAGE_SIZE,
  });
  const canWrite = canAdjust(context);
  const path = listPath(context);
  return (
    <>
      <PageHeader
        title="Stock adjustments"
        description={viewNote(context)}
        actions={
          canWrite ? (
            <>
              <Button variant="outline" asChild>
                <Link href={`${stockPath(context)}/opening`}>Opening stock</Link>
              </Button>
              <Button asChild>
                <Link href={`${path}/new`}>New adjustment</Link>
              </Button>
            </>
          ) : undefined
        }
      />
      <AdjustmentsTable
        rows={rows}
        totalCount={total}
        pageSize={PAGE_SIZE}
        basePath={path}
        today={todayInStore(context)}
        canWrite={canWrite}
      />
    </>
  );
}

/** `stock/adjustments/new`. */
export function NewAdjustmentScreen({ context }: { context: RequestContext }) {
  const path = listPath(context);
  return (
    <>
      <PageHeader
        title="New adjustment"
        description={viewNote(context)}
        breadcrumbs={[{ label: "Adjustments", href: path }, { label: "New adjustment" }]}
      />
      {canAdjust(context) ? (
        <AdjustmentForm tenant={tenantOf(context)} basePath={path} today={todayInStore(context)} />
      ) : (
        <ReadOnlyView />
      )}
    </>
  );
}

/** `stock/opening`: the opening stock grid, posted as an adjustment with reason `opening`. */
export function OpeningStockScreen({ context }: { context: RequestContext }) {
  const path = listPath(context);
  return (
    <>
      <PageHeader
        title="Opening stock"
        description={viewNote(context) ?? `Enter the stock on hand in ${context.storeName} with its cost.`}
        breadcrumbs={[{ label: "Adjustments", href: path }, { label: "Opening stock" }]}
      />
      {canAdjust(context) ? (
        <AdjustmentForm tenant={tenantOf(context)} basePath={path} today={todayInStore(context)} opening />
      ) : (
        <ReadOnlyView />
      )}
    </>
  );
}

const trimmed = (value: string | null) => (value === null ? "" : D(value).toFixed());

function formValues(doc: AdjustmentDetail): AdjustmentFormValues {
  return {
    id: doc.id,
    version: doc.version,
    adjustmentDate: doc.adjustmentDate,
    reason: doc.reason,
    notes: doc.notes ?? "",
    lines: doc.lines.map((line) => ({
      key: line.id,
      itemId: line.itemId,
      itemName: line.itemName,
      itemSku: line.itemSku,
      baseUnitCode: line.baseUnitCode,
      unitId: line.unitId,
      direction: line.direction,
      qty: trimmed(line.qty),
      unitCost: trimmed(line.unitCost),
      notes: line.notes ?? "",
    })),
  };
}

function AdjustmentLines({
  doc,
  movements,
  showCost,
}: {
  doc: AdjustmentDetail;
  movements: StockMovementRow[];
  showCost: boolean;
}) {
  const posted = new Map(movements.filter((m) => !m.reversesMovementId).map((m) => [m.docLineId, m]));
  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Item</TableHead>
            <TableHead>In / out</TableHead>
            <TableHead className="text-right">Qty</TableHead>
            <TableHead className="text-right">Base qty</TableHead>
            {showCost ? (
              <>
                <TableHead className="text-right">Cost per base unit</TableHead>
                <TableHead className="text-right">Value</TableHead>
              </>
            ) : null}
            <TableHead>Notes</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {doc.lines.map((line) => {
            // Outward lines and inward lines without an entered cost took the average at posting.
            const cost = line.unitCost ?? posted.get(line.id)?.unitCost ?? null;
            return (
              <TableRow key={line.id}>
                <TableCell className="whitespace-normal">
                  {line.itemName}
                  <span className="block text-xs text-muted-foreground">{line.itemSku}</span>
                </TableCell>
                <TableCell>{line.direction === "in" ? "In" : "Out"}</TableCell>
                <TableCell className="text-right">
                  <QtyText value={line.qty} unitCode={line.unitCode} />
                </TableCell>
                <TableCell className="text-right">
                  <QtyText value={line.baseQty} unitCode={line.baseUnitCode} />
                </TableCell>
                {showCost ? (
                  <>
                    <TableCell className="text-right tabular-nums">
                      {cost === null ? "—" : formatRate(cost, { maxDecimals: 6 })}
                    </TableCell>
                    <TableCell className="text-right">
                      <MoneyText value={cost === null ? null : D(line.baseQty).times(cost)} />
                    </TableCell>
                  </>
                ) : null}
                <TableCell className="whitespace-normal">{line.notes ?? "—"}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

/** `stock/adjustments/[id]`: the document, or its editor for `?edit=1` on a draft. */
export async function AdjustmentScreen({
  context,
  id,
  edit = false,
}: {
  context: RequestContext;
  id: string;
  edit?: boolean;
}) {
  const doc = (await getAdjustment(context, id)) ?? notFound();
  const opening = doc.reason === "opening";
  const title = opening ? "Opening stock" : "Stock adjustment";
  const name = doc.docNumber ?? "Draft";
  const path = listPath(context);
  const breadcrumbs = [{ label: "Adjustments", href: path }, { label: name }];
  const canWrite = canAdjust(context);

  if (edit && canWrite && doc.status === "draft") {
    const units = await listItemUnitOptions(
      context,
      doc.lines.map((line) => line.itemId),
    );
    return (
      <>
        <PageHeader title={`Edit ${title.toLowerCase()}`} description={viewNote(context)} breadcrumbs={breadcrumbs} />
        <AdjustmentForm
          key={doc.version}
          tenant={tenantOf(context)}
          basePath={path}
          today={todayInStore(context)}
          initial={formValues(doc)}
          initialUnits={Object.fromEntries([...units].map(([itemId, item]) => [itemId, item.units]))}
        />
      </>
    );
  }

  const [movements, audit] = await Promise.all([
    doc.status === "draft"
      ? []
      : listDocumentMovements(context, opening ? "opening_stock" : "stock_adjustment", doc.id),
    hasPermission(context, "audit.view") ? listEntityAudit(context, "stock_adjustment", doc.id) : null,
  ]);
  const visible = stripCostFields(context, movements, ["unitCost", "value", "avgCostAfter"]);
  const timeZone = context.storeTimezone;

  return (
    <>
      <PageHeader title={`${title} ${name}`} description={viewNote(context)} breadcrumbs={breadcrumbs} />
      <DocumentStatusHeader
        title={title}
        number={doc.docNumber}
        status={doc.status}
        cancelReason={doc.cancelReason}
        meta={[
          { label: "Date", value: <DateText value={doc.adjustmentDate} /> },
          { label: "Reason", value: ADJUSTMENT_REASON_LABELS[doc.reason] },
          { label: "Created by", value: doc.createdByName ?? "—" },
          ...(doc.postedAt
            ? [
                {
                  label: "Posted",
                  value: (
                    <>
                      <DateText value={doc.postedAt} timeZone={timeZone} withTime /> · {doc.postedByName ?? "—"}
                    </>
                  ),
                },
              ]
            : []),
          ...(doc.notes ? [{ label: "Notes", value: doc.notes }] : []),
          ...(doc.entryVisibility === "internal" ? [{ label: "Records", value: "Internal" }] : []),
        ]}
      />
      {canWrite ? (
        <div className="mb-4">
          <AdjustmentActions
            tenant={tenantOf(context)}
            document={{ id: doc.id, version: doc.version, status: doc.status }}
            basePath={path}
          />
        </div>
      ) : null}
      <Tabs defaultValue="lines" className="gap-4">
        <TabsList variant="line" aria-label="Document sections">
          <TabsTrigger value="lines">Lines</TabsTrigger>
          {doc.status === "draft" ? null : <TabsTrigger value="effects">Ledger effects</TabsTrigger>}
          {audit ? <TabsTrigger value="history">History</TabsTrigger> : null}
        </TabsList>
        <TabsContent value="lines">
          <AdjustmentLines doc={doc} movements={visible} showCost={hasPermission(context, "cost.view")} />
        </TabsContent>
        {doc.status === "draft" ? null : (
          <TabsContent value="effects">
            <LedgerEffectsTab movements={visible} />
          </TabsContent>
        )}
        {audit ? (
          <TabsContent value="history">
            <AuditTab entries={audit} timeZone={timeZone} />
          </TabsContent>
        ) : null}
      </Tabs>
    </>
  );
}
