"use client";

// Keyboard-first item picker: type on the closed field to search, arrows to move, Enter to choose, Esc to close.
import { ChevronsUpDownIcon } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { MoneyText } from "@/components/shared/money-text";
import { QtyText } from "@/components/shared/qty-text";
import { Button } from "@/components/ui/button";
import { Command, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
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

const DEBOUNCE_MS = 200;

type Result = { query: string; items: ItemSearchResult[]; error: string | null };

export function ItemCombobox({
  search,
  onSelect,
  placeholder = "Search items…",
  autoFocus,
  disabled,
}: ItemComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [active, setActive] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  const term = query.trim();
  const fresh = result?.query === term;
  // Results of the previous query stay visible but cannot be chosen while the next ones load.
  const items = term ? (result?.items ?? []) : [];
  const runSearch = useEffectEvent((value: string) => search(value));

  useEffect(() => {
    if (!open || !term) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      let next: Result;
      try {
        const response = await runSearch(term);
        next = response.ok
          ? { query: term, items: response.data, error: null }
          : { query: term, items: [], error: response.error.message };
      } catch {
        next = { query: term, items: [], error: "Search failed. Please try again." };
      }
      // A newer query (or closing) makes this answer stale.
      if (cancelled) return;
      setResult(next);
      setActive(next.items[0]?.id ?? "");
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, term]);

  const change = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setQuery("");
      setResult(null);
    }
  };

  const choose = (item: ItemSearchResult) => {
    change(false);
    onSelect(item);
  };

  let status: string | null = null;
  if (!term) status = "Type a name, SKU or brand.";
  else if (fresh && result.error) status = null;
  else if (fresh && items.length === 0) status = "No items found.";
  else if (!fresh && items.length === 0) status = "Searching…";

  return (
    <Popover open={open} onOpenChange={change}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          autoFocus={autoFocus}
          disabled={disabled}
          className="w-full justify-between font-normal text-muted-foreground"
          onKeyDown={(event) => {
            const typed = event.key.length === 1 && event.key !== " ";
            if (!typed || event.ctrlKey || event.metaKey || event.altKey) return;
            event.preventDefault();
            setQuery(event.key);
            setOpen(true);
          }}
        >
          <span className="truncate">{placeholder}</span>
          <ChevronsUpDownIcon aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        ref={contentRef}
        align="start"
        className="w-(--radix-popover-trigger-width) min-w-80 p-0"
        onOpenAutoFocus={(event) => {
          // Keep the typed first letter: focus with the caret at the end instead of selecting the text.
          event.preventDefault();
          const input = inputRef.current;
          input?.focus();
          input?.setSelectionRange(input.value.length, input.value.length);
        }}
        onCloseAutoFocus={(event) => {
          // Leave the focus where `onSelect` put it (e.g. the quantity field).
          const focused = document.activeElement;
          if (focused && focused !== document.body && !contentRef.current?.contains(focused)) event.preventDefault();
        }}
      >
        <Command shouldFilter={false} value={active} onValueChange={setActive} label="Items">
          <CommandInput ref={inputRef} value={query} onValueChange={setQuery} placeholder={placeholder} />
          <CommandList>
            {fresh && result.error ? (
              <p role="alert" className="px-3 py-4 text-sm text-destructive">
                {result.error}
              </p>
            ) : null}
            {status ? <p className="px-3 py-4 text-center text-sm text-muted-foreground">{status}</p> : null}
            {items.map((item) => (
              <CommandItem key={item.id} value={item.id} disabled={!fresh} onSelect={() => choose(item)}>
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
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
