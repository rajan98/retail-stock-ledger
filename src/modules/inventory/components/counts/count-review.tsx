import { cn } from "cn";
import { EmptyState } from "@/components/shared/empty-state";
import { MoneyText } from "@/components/shared/money-text";
import { QtyText } from "@/components/shared/qty-text";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { D } from "@/core/money";
import type { CountLineView } from "../../queries/counts";

export type CountReviewProps = {
  lines: CountLineView[];
  /** The viewer has `cost.view`. */
  showCost: boolean;
  draft: boolean;
};

/** The differences of a count with their value impact (spec modules/inventory §2.6). */
export function CountReview({ lines, showCost, draft }: CountReviewProps) {
  const differences = lines.filter((line) => line.differenceQty !== null && !D(line.differenceQty).isZero());
  const uncounted = lines.filter((line) => line.countedQty === null).length;

  return (
    <div className="flex flex-col gap-3">
      {draft ? <p className="text-sm text-muted-foreground">Only saved counts are shown here and posted.</p> : null}
      {uncounted > 0 ? (
        <p className="text-sm text-muted-foreground">
          {uncounted} {uncounted === 1 ? "item is" : "items are"} not counted; their stock does not change.
        </p>
      ) : null}
      {differences.length === 0 ? (
        <EmptyState title="No differences" description="Every counted item matches its expected stock." />
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Item</TableHead>
                <TableHead className="hidden text-right md:table-cell">At start</TableHead>
                <TableHead className="text-right">Expected</TableHead>
                <TableHead className="text-right">Counted</TableHead>
                <TableHead className="text-right">Difference</TableHead>
                {showCost ? <TableHead className="text-right">Value</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {differences.map((line) => (
                <TableRow key={line.lineId}>
                  <TableCell className="whitespace-normal">
                    <span className="block font-medium">{line.itemName}</span>
                    <span className="block text-xs text-muted-foreground">
                      {line.sku} · {line.unitCode}
                    </span>
                  </TableCell>
                  <TableCell className="hidden text-right md:table-cell">
                    <QtyText value={line.systemQty} />
                  </TableCell>
                  <TableCell className="text-right">
                    <QtyText value={line.expectedQty} />
                  </TableCell>
                  <TableCell className="text-right">
                    <QtyText value={line.countedQty} />
                  </TableCell>
                  <TableCell className={cn("text-right font-medium", D(line.differenceQty!).gt(0) && "text-green-700")}>
                    {D(line.differenceQty!).gt(0) ? "+" : ""}
                    <QtyText value={line.differenceQty} />
                  </TableCell>
                  {showCost ? (
                    <TableCell className="text-right">
                      <MoneyText value={line.value} />
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
