"use client";

import { useTable } from "@tanstack/react-table";
import { cn } from "cn";
import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon, Columns3Icon, MoreHorizontalIcon } from "lucide-react";
import Link from "next/link";
import { debounce, parseAsInteger, parseAsString, useQueryStates } from "nuqs";
import { useMemo, useTransition, type ReactNode } from "react";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { dataTableFeatures, type DataTableColumn } from "./columns";
import { nextSort, parseSort, serializeSort } from "./search-params";

export type DataTableFilter = {
  /** URL key; not `page`, `sort` or `q`. */
  key: string;
  label: string;
  options: { value: string; label: string }[];
};

export type DataTableRowAction = {
  label: string;
  /** A link action. */
  href?: string;
  /** A button action, e.g. opening a controlled `ConfirmDialog`. */
  onSelect?: () => void;
  destructive?: boolean;
  disabled?: boolean;
};

export type DataTableProps<TData extends object> = {
  /** Build with `createDataTableColumnHelper`; keep the array stable. */
  columns: DataTableColumn<TData>[];
  /** The rows of the current page only, already filtered and sorted by the server. */
  rows: TData[];
  /** Rows matching the current search and filters, across all pages. */
  totalCount: number;
  pageSize: number;
  getRowId?: (row: TData) => string;
  /** Shows a search box bound to `?q`. */
  searchPlaceholder?: string;
  filters?: DataTableFilter[];
  rowActions?: (row: TData) => DataTableRowAction[];
  /** Extra controls in the toolbar, e.g. an export button. */
  toolbar?: ReactNode;
  /** Shown when there is no data at all. */
  emptyState?: ReactNode;
  /** `{ columnId: false }` hides a column until the user enables it. */
  initialColumnVisibility?: Record<string, boolean>;
};

const ALL = "__all";

function RowActionsMenu({ actions }: { actions: DataTableRowAction[] }) {
  if (actions.length === 0) return null;
  return (
    // Not modal: a modal menu leaves the page unclickable when an action opens a dialog.
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Row actions">
          <MoreHorizontalIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        {actions.map((action) => (
          <DropdownMenuItem
            key={action.label}
            asChild={Boolean(action.href)}
            disabled={action.disabled}
            variant={action.destructive ? "destructive" : "default"}
            onSelect={action.onSelect}
          >
            {action.href ? <Link href={action.href}>{action.label}</Link> : action.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * Server-paginated list. Search, filters, sort and page live in the URL (nuqs, needs `NuqsAdapter`), and every change
 * re-renders the server page, which reads them with `parseTableParams`. Below `md` rows become cards.
 */
export function DataTable<TData extends object>({
  columns,
  rows,
  totalCount,
  pageSize,
  getRowId,
  searchPlaceholder,
  filters = [],
  rowActions,
  toolbar,
  emptyState,
  initialColumnVisibility = {},
}: DataTableProps<TData>) {
  const [pending, startTransition] = useTransition();
  const urlOptions = { shallow: false, startTransition };
  const [query, setQuery] = useQueryStates(
    { page: parseAsInteger.withDefault(1), sort: parseAsString, q: parseAsString.withDefault("") },
    urlOptions,
  );
  const filterKeys = filters.map((f) => f.key).join(",");
  const filterParsers = useMemo(
    () =>
      Object.fromEntries(
        filterKeys
          .split(",")
          .filter(Boolean)
          .map((key) => [key, parseAsString]),
      ),
    [filterKeys],
  );
  const [filterValues, setFilterValues] = useQueryStates(filterParsers, urlOptions);

  const table = useTable({
    features: dataTableFeatures,
    columns,
    data: rows,
    getRowId,
    initialState: { columnVisibility: initialColumnVisibility },
  });

  const sort = parseSort(query.sort);
  const page = Math.max(1, query.page);
  const pageCount = Math.max(1, Math.ceil(totalCount / pageSize));
  const filtered = Boolean(query.q) || filters.some((f) => filterValues[f.key]);
  const hideable = table.getAllLeafColumns().filter((column) => column.getCanHide());
  const columnLabel = (column: (typeof hideable)[number]) =>
    column.columnDef.meta?.label ?? (typeof column.columnDef.header === "string" ? column.columnDef.header : column.id);

  const clearFilters = () => {
    void setQuery({ q: null, page: null });
    void setFilterValues(Object.fromEntries(filters.map((f) => [f.key, null])));
  };

  const tableRows = table.getRowModel().rows;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        {searchPlaceholder ? (
          <Input
            type="search"
            aria-label={searchPlaceholder}
            placeholder={searchPlaceholder}
            maxLength={100}
            className="w-full sm:w-64"
            value={query.q}
            onChange={(event) => {
              const q = event.target.value;
              void setQuery({ q: q || null, page: null }, q ? { limitUrlUpdates: debounce(300) } : {});
            }}
          />
        ) : null}
        {filters.map((filter) => (
          <Select
            key={filter.key}
            value={filterValues[filter.key] ?? ALL}
            onValueChange={(value) => {
              void setFilterValues({ [filter.key]: value === ALL ? null : value });
              void setQuery({ page: null });
            }}
          >
            <SelectTrigger aria-label={filter.label}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{filter.label}: All</SelectItem>
              {filter.options.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ))}
        <div className="ml-auto flex items-center gap-2">
          {toolbar}
          {hideable.length > 1 ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline">
                  <Columns3Icon />
                  Columns
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                {hideable.map((column) => (
                  <DropdownMenuCheckboxItem
                    key={column.id}
                    checked={column.getIsVisible()}
                    onCheckedChange={(checked) => column.toggleVisibility(checked)}
                    onSelect={(event) => event.preventDefault()}
                  >
                    {columnLabel(column)}
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </div>

      <div aria-busy={pending} className={cn("transition-opacity", pending && "opacity-60")}>
        {tableRows.length === 0 ? (
          totalCount > 0 ? (
            <EmptyState title="Nothing on this page" />
          ) : filtered ? (
            <EmptyState
              title="No matching results"
              action={
                <Button variant="outline" onClick={clearFilters}>
                  Clear search and filters
                </Button>
              }
            />
          ) : (
            (emptyState ?? <EmptyState title="Nothing here yet" />)
          )
        ) : (
          <>
            <div className="hidden rounded-lg border md:block">
              <Table>
                <TableHeader>
                  {table.getHeaderGroups().map((group) => (
                    <TableRow key={group.id}>
                      {group.headers.map((header) => {
                        const { meta } = header.column.columnDef;
                        const direction = sort?.id === header.column.id ? (sort.desc ? "desc" : "asc") : null;
                        const SortIcon =
                          direction === "asc" ? ArrowUpIcon : direction === "desc" ? ArrowDownIcon : ArrowUpDownIcon;
                        const content = header.isPlaceholder ? null : <table.FlexRender header={header} />;
                        return (
                          <TableHead
                            key={header.id}
                            colSpan={header.colSpan}
                            className={cn(meta?.align === "right" && "text-right")}
                            aria-sort={direction ? (direction === "asc" ? "ascending" : "descending") : undefined}
                          >
                            {meta?.sortable ? (
                              <button
                                type="button"
                                className="inline-flex items-center gap-1 font-medium"
                                onClick={() =>
                                  void setQuery({
                                    sort: serializeSort(nextSort(sort, header.column.id)),
                                    page: null,
                                  })
                                }
                              >
                                {content}
                                <SortIcon aria-hidden className={cn("size-3.5", !direction && "opacity-40")} />
                              </button>
                            ) : (
                              content
                            )}
                          </TableHead>
                        );
                      })}
                      {rowActions ? (
                        <TableHead className="w-10">
                          <span className="sr-only">Actions</span>
                        </TableHead>
                      ) : null}
                    </TableRow>
                  ))}
                </TableHeader>
                <TableBody>
                  {tableRows.map((row) => (
                    <TableRow key={row.id}>
                      {row.getVisibleCells().map((cell) => (
                        <TableCell
                          key={cell.id}
                          className={cn(cell.column.columnDef.meta?.align === "right" && "text-right tabular-nums")}
                        >
                          <table.FlexRender cell={cell} />
                        </TableCell>
                      ))}
                      {rowActions ? (
                        <TableCell className="text-right">
                          <RowActionsMenu actions={rowActions(row.original)} />
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <ul className="flex flex-col gap-2 md:hidden">
              {tableRows.map((row) => {
                const cells = row.getVisibleCells();
                const title = cells.find((cell) => cell.column.columnDef.meta?.mobile === "title") ?? cells[0];
                return (
                  <li key={row.id} className="rounded-lg border p-3 text-sm">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 font-medium">{title ? <table.FlexRender cell={title} /> : null}</div>
                      {rowActions ? <RowActionsMenu actions={rowActions(row.original)} /> : null}
                    </div>
                    <dl className="mt-1 flex flex-col gap-1">
                      {cells
                        .filter((cell) => cell !== title && cell.column.columnDef.meta?.mobile !== "hidden")
                        .map((cell) => (
                          <div key={cell.id} className="flex justify-between gap-3">
                            <dt className="text-muted-foreground">{columnLabel(cell.column)}</dt>
                            <dd className="min-w-0 text-right">
                              <table.FlexRender cell={cell} />
                            </dd>
                          </div>
                        ))}
                    </dl>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>

      {totalCount > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm print:hidden">
          <p className="text-muted-foreground">
            {totalCount} {totalCount === 1 ? "result" : "results"} · Page {page} of {pageCount}
          </p>
          <div className="flex gap-2">
            <Button
              variant="outline"
              disabled={page <= 1}
              onClick={() => void setQuery({ page: Math.min(page - 1, pageCount) })}
            >
              Previous
            </Button>
            <Button variant="outline" disabled={page >= pageCount} onClick={() => void setQuery({ page: page + 1 })}>
              Next
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
