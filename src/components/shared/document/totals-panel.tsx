// Totals, GST breakup and round-off of a document, from `computeDocumentTotals` (spec 02 §6).
import { MoneyText } from "@/components/shared/money-text";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { D, formatPct } from "@/core/money";
import type { DocumentTotals } from "@/core/tax";

export type DocumentTotalsPanelProps = {
  totals: DocumentTotals;
  /** False hides every GST figure (composition and unregistered sales). Default true. */
  showTax?: boolean;
};

export function DocumentTotalsPanel({ totals, showTax = true }: DocumentTotalsPanelProps) {
  const rows: [label: string, value: string, always?: boolean][] = [
    ["Subtotal", totals.subtotal, true],
    ["Line discounts", D(totals.lineDiscountTotal).negated().toFixed(2)],
    ["Bill discount", D(totals.billDiscount).negated().toFixed(2)],
    ["Other charges", totals.otherCharges],
    ...(showTax
      ? ([
          ["Taxable value", totals.taxableTotal, true],
          ["CGST", totals.cgstTotal],
          ["SGST", totals.sgstTotal],
          ["IGST", totals.igstTotal],
        ] as [string, string, boolean?][])
      : []),
    ["Round off", totals.roundOff],
  ];
  const taxed = showTax && totals.taxSummary.some((row) => !D(row.tax).isZero());

  return (
    <section aria-label="Totals" className="flex w-full flex-col gap-3 sm:ml-auto sm:max-w-md">
      <dl className="flex flex-col gap-1 rounded-lg border p-3 text-sm">
        {rows
          .filter(([, value, always]) => always || !D(value).isZero())
          .map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{label}</dt>
              <dd>
                <MoneyText value={value} />
              </dd>
            </div>
          ))}
        <div className="flex justify-between gap-4 border-t pt-2 text-base font-semibold">
          <dt>Total</dt>
          <dd>
            <MoneyText value={totals.grandTotal} />
          </dd>
        </div>
      </dl>
      {taxed ? (
        <div className="overflow-x-auto rounded-lg border">
          <Table aria-label="GST breakup">
            <TableHeader>
              <TableRow>
                <TableHead>GST</TableHead>
                <TableHead className="text-right">Taxable</TableHead>
                <TableHead className="text-right">Tax</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {totals.taxSummary.map((row) => (
                <TableRow key={row.gstRate}>
                  <TableCell>{formatPct(row.gstRate)}</TableCell>
                  <TableCell className="text-right">
                    <MoneyText value={row.taxable} />
                  </TableCell>
                  <TableCell className="text-right">
                    <MoneyText value={row.tax} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : null}
    </section>
  );
}
