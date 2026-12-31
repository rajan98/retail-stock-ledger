"use client";

// Keyboard-first item picker over SearchCombobox.
import { MoneyText } from "@/components/shared/money-text";
import { QtyText } from "@/components/shared/qty-text";
import { SearchCombobox } from "@/components/shared/search-combobox";
import type { ActionResult } from "@/core/errors";
import type { ItemSearchResult } from "@/modules/catalog/types";

export type ItemComboboxProps = {
  /** Usually `(query) => searchItemsAction({ orgSlug, storeCode }, { query })`. */
  search: (query: string) => Promise<ActionResult<ItemSearchResult[]>>;
  onSelect: (item: ItemSearchResult) => void;
  placeholder?: string;
  autoFocus?: boolean;
  disabled?: boolean;
};

export function ItemCombobox({ placeholder = "Search items…", ...props }: ItemComboboxProps) {
  return (
    <SearchCombobox
      {...props}
      label="Items"
      placeholder={placeholder}
      typeHint="Type a name, SKU or brand."
      emptyText="No items found."
      renderItem={(item) => (
        <>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate">{item.name}</span>
            <span className="truncate text-xs text-muted-foreground">
              {item.sku}
              {item.matchedAlias ? ` · also "${item.matchedAlias}"` : ""}
              {typeof item.onHand === "string" ? (
                <>
                  {" · "}
                  <QtyText value={item.onHand} unitCode={item.baseUnitCode} />
                  {" in stock"}
                </>
              ) : null}
            </span>
          </span>
          <MoneyText value={item.sellingPrice} className="shrink-0 text-right" />
        </>
      )}
    />
  );
}
