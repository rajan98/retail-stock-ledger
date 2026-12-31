// The printable statement table.
import Link from "next/link";
import { DateText } from "@/components/shared/date-text";
import { MoneyText } from "@/components/shared/money-text";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DOC_TYPE_LABELS } from "@/core/documents/types";
import { D } from "@/core/money";
import type { PartyStatement, StatementEntry } from "../../queries/statements";

export type StatementTableProps = {
  statement: PartyStatement;
  /** The page of a document, or null when there is none the viewer may open. */
  documentHref: (entry: StatementEntry) => string | null;
};

const amount = (value: string) => (D(value).isZero() ? null : <MoneyText value={value} />);

export function StatementTable({ statement, documentHref }: StatementTableProps) {
  const { entries } = statement;

  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Date</TableHead>
            <TableHead>Particulars</TableHead>
            <TableHead className="text-right">Debit</TableHead>
            <TableHead className="text-right">Credit</TableHead>
            <TableHead className="text-right">Balance</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {statement.from ? (
            <TableRow>
              <TableCell>
                <DateText value={statement.from} />
              </TableCell>
              <TableCell className="font-medium" colSpan={3}>
                Opening balance
              </TableCell>
              <TableCell className="text-right">
                <MoneyText value={statement.openingBalance} />
              </TableCell>
            </TableRow>
          ) : null}
          {entries.map((entry) => {
            const label = [DOC_TYPE_LABELS[entry.docType], entry.docNumber].filter(Boolean).join(" ");
            const href = documentHref(entry);
            return (
              <TableRow key={entry.id}>
                <TableCell>
                  <DateText value={entry.date} />
                </TableCell>
                <TableCell className="min-w-40 whitespace-normal">
                  {href ? (
                    <Link href={href} className="font-medium underline-offset-4 hover:underline">
                      {label}
                    </Link>
                  ) : (
                    <span className="font-medium">{label}</span>
                  )}
                  {entry.isReversal ? <span className="text-muted-foreground"> (cancelled)</span> : null}
                  {entry.narration && entry.narration !== label ? (
                    <span className="block text-xs text-muted-foreground">{entry.narration}</span>
                  ) : null}
                </TableCell>
                <TableCell className="text-right">{amount(entry.debit)}</TableCell>
                <TableCell className="text-right">{amount(entry.credit)}</TableCell>
                <TableCell className="text-right">
                  <MoneyText value={entry.balance} />
                </TableCell>
              </TableRow>
            );
          })}
          {entries.length === 0 ? (
            <TableRow>
              <TableCell colSpan={5} className="text-center text-muted-foreground">
                No entries in this period.
              </TableCell>
            </TableRow>
          ) : null}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell colSpan={2}>Closing balance</TableCell>
            <TableCell className="text-right">
              <MoneyText value={statement.totalDebit} />
            </TableCell>
            <TableCell className="text-right">
              <MoneyText value={statement.totalCredit} />
            </TableCell>
            <TableCell className="text-right">
              <MoneyText value={statement.closingBalance} />
            </TableCell>
          </TableRow>
        </TableFooter>
      </Table>
    </div>
  );
}
