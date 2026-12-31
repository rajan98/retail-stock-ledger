"use client";

// Keyboard-first search-as-you-type picker behind ItemCombobox and the party pickers: type on the closed field to
// search, arrows to move, Enter to choose, Esc to close.
import { ChevronsUpDownIcon, PlusIcon } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState, type ReactNode, type Ref } from "react";
import { Button } from "@/components/ui/button";
import { Command, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { ActionResult } from "@/core/errors";

export type SearchComboboxProps<T extends { id: string }> = {
  search: (query: string) => Promise<ActionResult<T[]>>;
  onSelect: (item: T) => void;
  renderItem: (item: T) => ReactNode;
  /** Accessible name of the result list, e.g. "Items". */
  label: string;
  placeholder: string;
  /** Shown before anything is typed. */
  typeHint: string;
  emptyText: string;
  /** The chosen value on the closed field; the placeholder without it. */
  selectedText?: string;
  /** An extra entry below the results, e.g. quick-add. It gets the typed text. */
  action?: { label: (query: string) => string; onSelect: (query: string) => void };
  id?: string;
  autoFocus?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  /** The closed field, e.g. to focus it again. */
  ref?: Ref<HTMLButtonElement>;
};

const DEBOUNCE_MS = 200;
const ACTION_VALUE = "__action";

type Result<T> = { query: string; items: T[]; error: string | null };

export function SearchCombobox<T extends { id: string }>({
  search,
  onSelect,
  renderItem,
  label,
  placeholder,
  typeHint,
  emptyText,
  selectedText,
  action,
  id,
  autoFocus,
  disabled,
  invalid,
  ref,
}: SearchComboboxProps<T>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<Result<T> | null>(null);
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
      let next: Result<T>;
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
      setActive(next.items[0]?.id ?? ACTION_VALUE);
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

  const choose = (item: T) => {
    change(false);
    onSelect(item);
  };

  let status: string | null = null;
  if (!term) status = typeHint;
  else if (fresh && result.error) status = null;
  else if (fresh && items.length === 0) status = emptyText;
  else if (!fresh && items.length === 0) status = "Searching…";

  return (
    <Popover open={open} onOpenChange={change}>
      <PopoverTrigger asChild>
        <Button
          ref={ref}
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-invalid={invalid}
          autoFocus={autoFocus}
          disabled={disabled}
          className={`w-full justify-between font-normal ${selectedText ? "" : "text-muted-foreground"}`}
          onKeyDown={(event) => {
            const typed = event.key.length === 1 && event.key !== " ";
            if (!typed || event.ctrlKey || event.metaKey || event.altKey) return;
            event.preventDefault();
            setQuery(event.key);
            setOpen(true);
          }}
        >
          <span className="truncate">{selectedText ?? placeholder}</span>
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
        <Command shouldFilter={false} value={active} onValueChange={setActive} label={label}>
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
                {renderItem(item)}
              </CommandItem>
            ))}
            {action ? (
              <CommandItem
                value={ACTION_VALUE}
                disabled={Boolean(term) && !fresh}
                onSelect={() => {
                  change(false);
                  action.onSelect(term);
                }}
              >
                <PlusIcon aria-hidden />
                {action.label(term)}
              </CommandItem>
            ) : null}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
