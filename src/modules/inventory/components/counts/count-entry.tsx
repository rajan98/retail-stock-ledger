"use client";

import { useEffect, useState } from "react";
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

/** Entry mode of a draft count: one large field per item, saved in batches. Only changed entries are sent. */
export function CountEntry({ tenant, countId, lines }: CountEntryProps) {
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [query, setQuery] = useState("");
  const [uncountedOnly, setUncountedOnly] = useState(false);
  const [limit, setLimit] = useState(SHOWN);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const unsaved = Object.keys(edits).length;
  const counted = lines.filter((line) => (edits[line.lineId] ?? savedText(line)) !== "").length;

  useEffect(() => {
    if (unsaved === 0) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  const term = query.trim().toLowerCase();
  const matching = lines.filter(
    (line) =>
      (!term || `${line.itemName} ${line.sku}`.toLowerCase().includes(term)) &&
      (!uncountedOnly || line.countedQty === null),
  );
  const shown = matching.slice(0, limit);

  const change = (line: CountEntryLine, value: string) =>
    setEdits((current) => {
      const next = { ...current, [line.lineId]: value };
      if (value === savedText(line)) delete next[line.lineId];
      return next;
    });

  const save = async () => {
    setError(null);
    const entries = Object.entries(edits).map(([lineId, value]) => ({ lineId, countedQty: value || null }));
    const batches = Array.from({ length: Math.ceil(entries.length / BATCH) }, (_, i) =>
      entries.slice(i * BATCH, (i + 1) * BATCH),
    );
    if (!batches.every((batch) => countEntriesSchema.safeParse({ countId, entries: batch }).success)) {
      setError("Please check the quantities: use up to 3 decimals.");
      return;
    }
    setSaving(true);
    for (const batch of batches) {
      const result = await saveCountEntriesAction(tenant, { countId, entries: batch });
      if (!result.ok) {
        setError(result.error.message);
        toast.error(result.error.message);
        setSaving(false);
        return;
      }
      // Entries typed while saving stay unsaved.
      setEdits((current) => {
        const next = { ...current };
        for (const { lineId, countedQty } of batch) if (next[lineId] === (countedQty ?? "")) delete next[lineId];
        return next;
      });
    }
    setSaving(false);
    toast.success("Counts saved.");
  };

  /** Enter moves to the next item, so counting needs no other taps. */
  const next = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const fields = [...document.querySelectorAll<HTMLInputElement>("input[data-count-qty]")];
    fields[fields.indexOf(event.currentTarget) + 1]?.focus();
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
        <Button disabled={unsaved === 0 || saving} onClick={() => void save()}>
          {saving ? "Saving…" : "Save counts"}
        </Button>
      </div>
    </div>
  );
}
