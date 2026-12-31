import { EmptyState } from "@/components/shared/empty-state";
import { MoneyText } from "@/components/shared/money-text";
import { QtyText } from "@/components/shared/qty-text";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { D, formatRate } from "@/core/money";

/** Matches the stock movement rows of a document (inventory `listDocumentMovements`). */
export type LedgerEffectRow = {
  id: string;
  itemName: string;
  baseUnitCode: string;
  qtyIn: string;
  qtyOut: string;
  /** Null when the viewer may not see costs. */
  unitCost: string | null;
  value: string | null;
  balanceQtyAfter: string | null;
};

/** What a posted document changed. Party ledger effects join this in P04. */
export function LedgerEffectsTab({ movements }: { movements: LedgerEffectRow[] }) {
  if (movements.length === 0) return <EmptyState title="No stock changes" />;
  // Costs are absent without `cost.view` and for items with entries outside the viewer's view.
  const showCost = movements.some((m) => m.unitCost !== null || m.value !== null);
  const showBalance = movements.some((m) => m.balanceQtyAfter !== null);
  const moved = (value: string, unitCode: string) =>
    D(value).isZero() ? "—" : <QtyText value={value} unitCode={unitCode} />;

  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Item</TableHead>
            <TableHead className="text-right">In</TableHead>
            <TableHead className="text-right">Out</TableHead>
            {showCost ? (
              <>
                <TableHead className="text-right">Unit cost</TableHead>
                <TableHead className="text-right">Value</TableHead>
              </>
            ) : null}
            {showBalance ? <TableHead className="text-right">Balance after</TableHead> : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {movements.map((movement) => (
            <TableRow key={movement.id}>
              <TableCell className="whitespace-normal">{movement.itemName}</TableCell>
              <TableCell className="text-right tabular-nums">{moved(movement.qtyIn, movement.baseUnitCode)}</TableCell>
              <TableCell className="text-right tabular-nums">{moved(movement.qtyOut, movement.baseUnitCode)}</TableCell>
              {showCost ? (
                <>
                  <TableCell className="text-right tabular-nums">
                    {movement.unitCost === null ? "—" : formatRate(movement.unitCost)}
                  </TableCell>
                  <TableCell className="text-right">
                    <MoneyText value={movement.value} />
                  </TableCell>
                </>
              ) : null}
              {showBalance ? (
                <TableCell className="text-right">
                  <QtyText value={movement.balanceQtyAfter} unitCode={movement.baseUnitCode} />
                </TableCell>
              ) : null}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
