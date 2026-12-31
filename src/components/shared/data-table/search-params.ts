// The URL state of DataTable. No "use client": server pages parse the same keys the table writes.

export type TableSort = { id: string; desc: boolean };

export type TableParams<K extends string = never> = {
  /** 1-based. */
  page: number;
  sort: TableSort | null;
  search: string;
  filters: Partial<Record<K, string>>;
};

type SearchParams = Record<string, string | string[] | undefined>;

const MAX_PAGE = 1_000_000;
const MAX_SEARCH_LENGTH = 100;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** `name` is ascending, `-name` is descending. */
export function parseSort(value: string | null | undefined): TableSort | null {
  if (!value) return null;
  const desc = value.startsWith("-");
  const id = desc ? value.slice(1) : value;
  return id ? { id, desc } : null;
}

export const serializeSort = (sort: TableSort | null) => (sort ? `${sort.desc ? "-" : ""}${sort.id}` : null);

/** Header click cycle: ascending, descending, back to the default order. */
export function nextSort(current: TableSort | null, id: string): TableSort | null {
  if (current?.id !== id) return { id, desc: false };
  return current.desc ? null : { id, desc: true };
}

/**
 * Reads `?page`, `?sort`, `?q` and the filter keys from a page's `searchParams`. Only ids in `sortableIds` are
 * accepted, so the result is safe to map to columns. Filter values are raw: validate them before querying.
 */
export function parseTableParams<K extends string = never>(
  searchParams: SearchParams,
  options: { sortableIds?: readonly string[]; defaultSort?: TableSort; filterKeys?: readonly K[] } = {},
): TableParams<K> {
  const page = Number(first(searchParams.page));
  const sort = parseSort(first(searchParams.sort));
  const filters: Partial<Record<K, string>> = {};
  for (const key of options.filterKeys ?? []) {
    const value = first(searchParams[key]);
    if (value) filters[key] = value;
  }
  return {
    page: Number.isInteger(page) && page >= 1 ? Math.min(page, MAX_PAGE) : 1,
    sort: sort && options.sortableIds?.includes(sort.id) ? sort : (options.defaultSort ?? null),
    search: (first(searchParams.q) ?? "").trim().slice(0, MAX_SEARCH_LENGTH),
    filters,
  };
}
