// The Price history tab. The query already applies cost visibility and the entry view.
import { EmptyState } from "@/components/shared/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate, formatDateTime } from "@/core/dates/dates";
import { formatRate } from "@/core/money";
import type { PriceHistoryRow } from "../../queries/prices";
import type { PriceSource, PriceType } from "../../types";

const PRICE_LABELS: Record<PriceType, string> = { mrp: "MRP", selling: "Selling price", purchase: "Purchase rate" };
const SOURCE_LABELS: Record<PriceSource, string> = {
  manual: "Manual",
  purchase_post: "Purchase bill",
  legacy_import: "Import",
};

export function PriceHistoryTable({ rows, timeZone }: { rows: PriceHistoryRow[]; timeZone: string }) {
  if (rows.length === 0) return <EmptyState title="No price changes yet" />;
  const price = (value: string | null, type: PriceType) =>
    value === null ? "—" : formatRate(value, { maxDecimals: type === "purchase" ? 6 : 2 });

  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Changed</TableHead>
            <TableHead>Effective</TableHead>
            <TableHead>Price</TableHead>
            <TableHead className="text-right">Old</TableHead>
            <TableHead className="text-right">New</TableHead>
            <TableHead>Source</TableHead>
            <TableHead>By</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.id}>
              <TableCell>{formatDateTime(row.createdAt, timeZone)}</TableCell>
              <TableCell>{formatDate(row.effectiveDate)}</TableCell>
              <TableCell>{PRICE_LABELS[row.priceType]}</TableCell>
              <TableCell className="text-right tabular-nums">{price(row.oldValue, row.priceType)}</TableCell>
              <TableCell className="text-right tabular-nums">{price(row.newValue, row.priceType)}</TableCell>
              <TableCell>{SOURCE_LABELS[row.source]}</TableCell>
              <TableCell>{row.changedByName ?? "—"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
