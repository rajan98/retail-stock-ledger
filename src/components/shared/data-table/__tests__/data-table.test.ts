// Server-render smoke test: guards the TanStack v9 wiring and reading table state from the URL.
import { withNuqsTestingAdapter } from "nuqs/adapters/testing";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createDataTableColumnHelper } from "../columns";
import { DataTable, type DataTableProps } from "../data-table";

type Row = { id: string; name: string; city: string; secret: string };

const column = createDataTableColumnHelper<Row>();
const columns = column.columns([
  column.accessor("name", { header: "Name", meta: { sortable: true } }),
  column.accessor("city", { header: "City", cell: (info) => `City: ${info.getValue()}` }),
  column.accessor("secret", { header: "Secret" }),
]);

function html(props: Partial<DataTableProps<Row>>, searchParams = "") {
  const table = createElement(DataTable<Row>, {
    columns,
    rows: [{ id: "1", name: "Asha", city: "Pune", secret: "hidden-value" }],
    totalCount: 3,
    pageSize: 1,
    initialColumnVisibility: { secret: false },
    ...props,
  });
  return renderToStaticMarkup(createElement(withNuqsTestingAdapter({ searchParams }), null, table));
}

describe("DataTable", () => {
  it("renders visible cells with the sort and page from the URL", () => {
    const markup = html({}, "?sort=-name&page=2");
    expect(markup).toContain("Asha");
    expect(markup).toContain("City: Pune");
    expect(markup).not.toContain("hidden-value");
    expect(markup).toContain('aria-sort="descending"');
    expect(markup).toContain("Page 2 of 3");
  });

  it("offers to clear a search that matches nothing", () => {
    expect(html({ rows: [], totalCount: 0 }, "?q=zzz")).toContain("Clear search and filters");
    expect(html({ rows: [], totalCount: 0 })).toContain("Nothing here yet");
  });
});
