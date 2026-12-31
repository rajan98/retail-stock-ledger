"use client";

// Editor of a stock adjustment draft, and (with `opening`) the opening stock entry grid.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import {
  DocumentLinesEditor,
  lineColumns,
  type DocumentLine,
  type ItemUnitOption,
  type LineColumn,
} from "@/components/shared/document/lines-editor";
import { DateInput } from "@/components/shared/form/decimal-inputs";
import { FormError, FormField, TextAreaField } from "@/components/shared/form/form-fields";
import { OptionSelect } from "@/components/shared/form/option-select";
import { MoneyText } from "@/components/shared/money-text";
import { Button } from "@/components/ui/button";
import { newId } from "@/core/ids";
import { D, formatQty, sum, type Decimal } from "@/core/money";
import { searchItemsWithStockAction } from "../../stock-actions";
import { getItemUnitOptionsAction, postOpeningStockAction, saveAdjustmentAction } from "../../adjustment-actions";
import { ADJUSTMENT_REASON_LABELS, ADJUSTMENT_REASONS, type AdjustmentReason, type LineDirection } from "../../types";
import { adjustmentSchema } from "../../validators";

export type AdjustmentFormLine = DocumentLine & {
  direction: LineDirection;
  qty: string;
  unitCost: string;
  notes: string;
};

export type AdjustmentFormValues = {
  id: string;
  version: number;
  adjustmentDate: string;
  reason: AdjustmentReason;
  notes: string;
  lines: AdjustmentFormLine[];
};

export type AdjustmentFormProps = {
  tenant: { orgSlug: string; storeCode: string };
  /** The adjustments list; a saved draft opens below it. */
  basePath: string;
  /** Today in the store's time zone. */
  today: string;
  /** Opening stock entry: reason fixed to `opening`, every line adds stock and needs a cost. */
  opening?: boolean;
  /** An existing draft; a new one otherwise. */
  initial?: AdjustmentFormValues;
  initialUnits?: Record<string, ItemUnitOption[]>;
};

const DECIMAL = /^(\d+(\.\d*)?|\.\d+)$/;
const numberOf = (text: string): Decimal | null => (DECIMAL.test(text.trim()) ? D(text.trim()) : null);

/** Value of an inward line at the entered cost, or null when it cannot be known yet. */
function lineValue(line: AdjustmentFormLine, unit: ItemUnitOption | undefined): Decimal | null {
  const qty = numberOf(line.qty);
  const cost = line.direction === "in" ? numberOf(line.unitCost) : null;
  return qty && cost && unit ? qty.times(unit.factorToBase).times(cost).toDecimalPlaces(2) : null;
}

const valueColumn: LineColumn<AdjustmentFormLine> = {
  id: "value",
  header: "Value",
  type: "computed",
  render: (line, unit) => {
    const value = lineValue(line, unit);
    const qty = numberOf(line.qty);
    return (
      <>
        {value ? <MoneyText value={value} /> : line.direction === "out" ? "At average cost" : "—"}
        {unit && !unit.isBase && qty ? (
          <span className="block text-xs text-muted-foreground">
            = {formatQty(qty.times(unit.factorToBase), line.baseUnitCode)}
          </span>
        ) : null}
      </>
    );
  },
};

const directionColumn: LineColumn<AdjustmentFormLine> = {
  id: "direction",
  header: "Add or remove",
  type: "select",
  field: "direction",
  options: [
    { value: "in", label: "Add (in)" },
    { value: "out", label: "Remove (out)" },
  ],
  width: "minmax(8rem,1fr)",
};

const COST_COLUMN: LineColumn<AdjustmentFormLine> = {
  id: "unitCost",
  header: "Cost per base unit",
  type: "decimal",
  format: "rate",
  field: "unitCost",
  disabled: (line) => line.direction === "out",
};

const OPENING_COLUMNS = [
  lineColumns.qty<AdjustmentFormLine>(),
  lineColumns.unit<AdjustmentFormLine>(),
  COST_COLUMN,
  valueColumn,
];
const ADJUSTMENT_COLUMNS = [directionColumn, ...OPENING_COLUMNS, lineColumns.notes<AdjustmentFormLine>()];
/** Opening stock only adds, so it needs no direction. */
const ADJUSTMENT_OPENING_COLUMNS = ADJUSTMENT_COLUMNS.slice(1);

const defaultDirection = (reason: AdjustmentReason): LineDirection =>
  reason === "found" || reason === "opening" ? "in" : "out";

export function AdjustmentForm({
  tenant,
  basePath,
  today,
  opening = false,
  initial,
  initialUnits,
}: AdjustmentFormProps) {
  const router = useRouter();
  const [date, setDate] = useState(initial?.adjustmentDate ?? today);
  const [reason, setReason] = useState<AdjustmentReason>(initial?.reason ?? (opening ? "opening" : "damage"));
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [lines, setLines] = useState<AdjustmentFormLine[]>(initial?.lines ?? []);
  // The editor loads units; the totals need them too.
  const [units, setUnits] = useState<Record<string, ItemUnitOption[]>>(initialUnits ?? {});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const chooseReason = (next: AdjustmentReason) => {
    setReason(next);
    if (next === "opening") setLines((current) => current.map((line) => ({ ...line, direction: "in" })));
  };

  const loadUnits = async (itemId: string) => {
    const result = await getItemUnitOptionsAction(tenant, { itemId });
    if (result.ok) setUnits((current) => ({ ...current, [itemId]: result.data }));
    return result;
  };

  const searchItems = async (query: string) => {
    const result = await searchItemsWithStockAction(tenant, { query });
    return result.ok ? { ...result, data: result.data.filter((item) => item.trackStock) } : result;
  };

  const payload = () => ({
    id: initial?.id,
    version: initial?.version,
    adjustmentDate: date,
    reason,
    notes,
    lines: lines.map((line) => ({
      itemId: line.itemId,
      direction: line.direction,
      qty: line.qty,
      unitId: line.unitId,
      unitCost: line.direction === "in" ? line.unitCost : "",
      notes: line.notes,
    })),
  });

  const validate = () => {
    const parsed = adjustmentSchema.safeParse(payload());
    const found: Record<string, string> = {};
    for (const issue of parsed.error?.issues ?? []) found[issue.path.join(".")] ??= issue.message;
    setErrors(found);
    setFormError(parsed.success ? null : "Please check the highlighted fields.");
    return parsed.success;
  };

  const submit = async (mode: "save" | "post") => {
    setBusy(true);
    setFormError(null);
    const action = mode === "post" ? postOpeningStockAction : saveAdjustmentAction;
    const result = await action(tenant, payload()).catch(() => null);
    if (!result?.ok) {
      const message = result?.error.message ?? "Something went wrong. Please try again.";
      setFormError(message);
      toast.error(message);
      setBusy(false);
      return;
    }
    // Stays busy until the next page shows, so nothing is sent twice.
    toast.success(mode === "post" ? "Opening stock posted." : "Draft saved.");
    router.push(`${basePath}/${result.data.id}`);
  };

  const values = lines.map((line) =>
    lineValue(
      line,
      units[line.itemId]?.find((u) => u.unitId === line.unitId),
    ),
  );
  const columns = opening ? OPENING_COLUMNS : reason === "opening" ? ADJUSTMENT_OPENING_COLUMNS : ADJUSTMENT_COLUMNS;

  return (
    <form
      method="post"
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (validate()) void submit("save");
      }}
    >
      <FormError message={formError} />
      <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
        <FormField id="adjustment-date" label="Date" error={{ message: errors.adjustmentDate }}>
          <DateInput
            id="adjustment-date"
            aria-invalid={Boolean(errors.adjustmentDate)}
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </FormField>
        {opening ? null : (
          <FormField id="adjustment-reason" label="Reason" error={{ message: errors.reason }}>
            <OptionSelect
              id="adjustment-reason"
              value={reason}
              onChange={(next) => chooseReason(next as AdjustmentReason)}
              options={ADJUSTMENT_REASONS.map((value) => ({ value, label: ADJUSTMENT_REASON_LABELS[value] }))}
            />
          </FormField>
        )}
        <div className="sm:col-span-2">
          <TextAreaField
            id="adjustment-notes"
            label="Notes"
            maxLength={500}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </div>
      </div>

      <DocumentLinesEditor
        lines={lines}
        onChange={setLines}
        columns={columns}
        searchItems={searchItems}
        createLine={(item) => ({
          key: newId(),
          itemId: item.id,
          itemName: item.name,
          itemSku: item.sku,
          baseUnitCode: item.baseUnitCode,
          unitId: "",
          direction: defaultDirection(reason),
          qty: "1",
          unitCost: "",
          notes: "",
        })}
        loadUnits={loadUnits}
        initialUnits={initialUnits}
        errors={errors}
        disabled={busy}
      />

      {values.length > 0 && values.every((value) => value !== null) ? (
        <p className="text-right text-sm font-medium">
          Total value added: <MoneyText value={sum(values as Decimal[])} />
        </p>
      ) : null}

      <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t bg-background py-3">
        <Button variant="outline" asChild>
          <Link href={initial ? `${basePath}/${initial.id}` : basePath}>Cancel</Link>
        </Button>
        <Button type="submit" variant={opening ? "outline" : "default"} disabled={busy}>
          {busy ? "Saving…" : "Save draft"}
        </Button>
        {opening ? (
          <Button type="button" disabled={busy} onClick={() => validate() && setConfirming(true)}>
            Post opening stock
          </Button>
        ) : null}
      </div>

      {confirming ? (
        <ConfirmDialog
          title="Post opening stock?"
          description={`Adds ${lines.length} ${lines.length === 1 ? "line" : "lines"} to stock at the entered costs. A posted document cannot be edited, only cancelled.`}
          confirmLabel="Post"
          open
          onOpenChange={setConfirming}
          onConfirm={() => submit("post")}
        />
      ) : null}
    </form>
  );
}
