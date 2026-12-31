"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import { QtyInput } from "@/components/shared/form/decimal-inputs";
import { FormError } from "@/components/shared/form/form-fields";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { D } from "@/core/money";
import { saveCountEntriesAction } from "../../count-actions";
import { countEntriesSchema } from "../../validators";

export type CountEntryLine = {
  lineId: string;
  itemName: string;
  sku: string;
  unitCode: string;
  countedQty: string | null;
};

export type CountEntryProps = {
  tenant: { orgSlug: string; storeCode: string };
  countId: string;
  lines: CountEntryLine[];
};

/** Entries saved per request; the limit of `countEntriesSchema`. */
const BATCH = 500;
/** Rows rendered at a time, so large counts stay fast on phones. */
const SHOWN = 100;

const savedText = (line: CountEntryLine) => (line.countedQty === null ? "" : D(line.countedQty).toFixed());

/** Quiet time after leaving a field before it is saved. */
const AUTOSAVE_MS = 800;

const entryOf = ([lineId, value]: [string, string]) => ({ lineId, countedQty: value || null });

/**
 * Entry mode of a draft count: one large field per item. Each entry is saved shortly after leaving its field, so the
 * expected quantity is the stock at counting time; only changed entries are sent.
 */
export function CountEntry({ tenant, countId, lines }: CountEntryProps) {
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [query, setQuery] = useState("");
  const [uncountedOnly, setUncountedOnly] = useState(false);
  const [limit, setLimit] = useState(SHOWN);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editsRef = useRef(edits);
  const focused = useRef<string | null>(null);
  const busy = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const unsaved = Object.keys(edits).length;
  const counted = lines.filter((line) => (edits[line.lineId] ?? savedText(line)) !== "").length;

  useEffect(() => {
    if (unsaved === 0) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const term = query.trim().toLowerCase();
  const matching = lines.filter(
    (line) =>
      (!term || `${line.itemName} ${line.sku}`.toLowerCase().includes(term)) &&
      (!uncountedOnly || line.countedQty === null),
  );
  const shown = matching.slice(0, limit);

  const update = (next: (current: Record<string, string>) => Record<string, string>) => {
    editsRef.current = next(editsRef.current);
    setEdits(editsRef.current);
  };

  const change = (line: CountEntryLine, value: string) =>
    update((current) => {
      const next = { ...current, [line.lineId]: value };
      if (value === savedText(line)) delete next[line.lineId];
      return next;
    });

  /** Saves the changed entries; `all` includes the field being typed in (the Save button). */
  const save = async (all: boolean) => {
    clearTimeout(timer.current);
    if (busy.current) return schedule();
    const changed = Object.entries(editsRef.current).filter(([lineId]) => all || lineId !== focused.current);
    // A half-typed or invalid value waits; the Save button reports it.
    const valid = changed
      .map(entryOf)
      .filter((entry) => countEntriesSchema.safeParse({ countId, entries: [entry] }).success);
    if (all && valid.length < changed.length) setError("Please check the quantities: use up to 3 decimals.");
    else setError(null);
    if (valid.length === 0) return;

    busy.current = true;
    setSaving(true);
    try {
      for (let at = 0; at < valid.length; at += BATCH) {
        const batch = valid.slice(at, at + BATCH);
        const result = await saveCountEntriesAction(tenant, { countId, entries: batch });
        if (!result.ok) {
          setError(result.error.message);
          toast.error(result.error.message);
          return;
        }
        // Entries changed while saving stay unsaved.
        update((current) => {
          const next = { ...current };
          for (const { lineId, countedQty } of batch) if (next[lineId] === (countedQty ?? "")) delete next[lineId];
          return next;
        });
      }
      if (all) toast.success("Counts saved.");
    } catch {
      setError("Could not save. Check your connection; your entries are kept.");
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  function schedule() {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(false), AUTOSAVE_MS);
  }

  /** Enter moves to the next item, so counting needs no other taps. */
  const next = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const fields = [...document.querySelectorAll<HTMLInputElement>("input[data-count-qty]")];
    const target = fields[fields.indexOf(event.currentTarget) + 1];
    if (target) target.focus();
    else event.currentTarget.blur();
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Input
          type="search"
          aria-label="Find an item"
          placeholder="Find an item"
          className="w-full sm:w-72"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setLimit(SHOWN);
          }}
        />
        <div className="flex items-center gap-2">
          <Checkbox
            id="uncounted-only"
            checked={uncountedOnly}
            onCheckedChange={(checked) => setUncountedOnly(checked === true)}
          />
          <Label htmlFor="uncounted-only">Not counted only</Label>
        </div>
      </div>
      <FormError message={error} />
      {shown.length === 0 ? (
        <EmptyState title="No items to show" />
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border">
          {shown.map((line) => (
            <li key={line.lineId} className="flex items-center gap-3 p-3">
              <label htmlFor={`qty-${line.lineId}`} className="min-w-0 flex-1">
                <span className="block font-medium">{line.itemName}</span>
                <span className="block text-xs text-muted-foreground">{line.sku}</span>
              </label>
              <QtyInput
                id={`qty-${line.lineId}`}
                data-count-qty
                enterKeyHint="next"
                className="h-11 w-24 text-right text-base"
                value={edits[line.lineId] ?? savedText(line)}
                onChange={(event) => change(line, event.target.value)}
                onKeyDown={next}
                onFocus={() => {
                  focused.current = line.lineId;
                }}
                onBlur={() => {
                  focused.current = null;
                  if (line.lineId in editsRef.current) schedule();
                }}
              />
              <span className="w-10 text-sm text-muted-foreground">{line.unitCode}</span>
            </li>
          ))}
        </ul>
      )}
      {matching.length > shown.length ? (
        <Button variant="outline" onClick={() => setLimit(limit + SHOWN)}>
          Show more ({matching.length - shown.length} left)
        </Button>
      ) : null}
      <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-2 border-t bg-background py-3">
        <p className="mr-auto text-sm text-muted-foreground" aria-live="polite">
          {counted} of {lines.length} counted · {unsaved === 0 ? "all saved" : `${unsaved} unsaved`}
        </p>
        <Button disabled={unsaved === 0 || saving} onClick={() => void save(true)}>
          {saving ? "Saving…" : "Save counts"}
        </Button>
      </div>
    </div>
  );
}
