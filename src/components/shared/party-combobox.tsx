"use client";

// Supplier and customer pickers over SearchCombobox, with quick-add (name and phone) through a passed action.
import { useRef, useState } from "react";
import { FormError, TextField } from "@/components/shared/form/form-fields";
import { SearchCombobox } from "@/components/shared/search-combobox";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FieldGroup } from "@/components/ui/field";
import type { ActionResult } from "@/core/errors";
import { useActionForm } from "@/hooks/use-action-form";
import type { CustomerOption, SupplierOption } from "@/modules/parties/types";
import { quickCustomerSchema } from "@/modules/parties/validators";

export type QuickAddValues = { name: string; phone?: string | null };

export type PartyComboboxProps<T> = {
  /** Usually `(query) => searchSuppliersAction({ orgSlug }, { query })`. */
  search: (query: string) => Promise<ActionResult<T[]>>;
  onSelect: (party: T) => void;
  /** The chosen party, shown on the closed field. */
  value?: T | null;
  /** Offers "Add new" when present, e.g. `(values) => quickAddSupplierAction({ orgSlug }, values)`. */
  create?: (values: QuickAddValues) => Promise<ActionResult<T>>;
  placeholder?: string;
  id?: string;
  autoFocus?: boolean;
  disabled?: boolean;
  invalid?: boolean;
};

type Named = { id: string; name: string; phone: string | null };

const PHONE_LIKE = /^\+?[\d -]+$/;

/** The typed text starts the new party as its phone number or its name. */
const draftFrom = (query: string): QuickAddValues =>
  PHONE_LIKE.test(query) ? { name: "", phone: query } : { name: query, phone: "" };

function QuickAddDialog<T>({
  noun,
  draft,
  create,
  onCreated,
  onClose,
  onClosed,
}: {
  noun: string;
  draft: QuickAddValues;
  create: (values: QuickAddValues) => Promise<ActionResult<T>>;
  onCreated: (party: T) => void;
  onClose: () => void;
  onClosed: () => void;
}) {
  const { form, onSubmit, pending, formError } = useActionForm({
    schema: quickCustomerSchema,
    action: create,
    defaultValues: draft,
    successMessage: `Added the ${noun}.`,
    onSuccess: (party) => {
      onCreated(party);
      onClose();
    },
  });
  const { errors } = form.formState;

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent
        className="sm:max-w-sm"
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onClosed();
        }}
      >
        <DialogHeader>
          <DialogTitle>New {noun}</DialogTitle>
        </DialogHeader>
        <form
          method="post"
          noValidate
          onSubmit={(event) => {
            // The picker can sit inside another form; React events bubble through the dialog portal.
            event.stopPropagation();
            void onSubmit(event);
          }}
        >
          <FieldGroup>
            <FormError message={formError} />
            <TextField id="quick-party-name" label="Name" autoFocus error={errors.name} {...form.register("name")} />
            <TextField
              id="quick-party-phone"
              label="Phone"
              type="tel"
              inputMode="tel"
              error={errors.phone}
              {...form.register("phone")}
            />
            <DialogFooter>
              <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Saving…" : `Add ${noun}`}
              </Button>
            </DialogFooter>
          </FieldGroup>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PartyCombobox<T extends Named>({
  noun,
  label,
  badge,
  search,
  onSelect,
  value,
  create,
  placeholder,
  ...props
}: PartyComboboxProps<T> & { noun: string; label: string; badge?: (party: T) => string | null }) {
  const [draft, setDraft] = useState<QuickAddValues | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <SearchCombobox
        {...props}
        ref={triggerRef}
        search={search}
        onSelect={onSelect}
        label={label}
        placeholder={placeholder ?? `Search ${label.toLowerCase()}…`}
        selectedText={value?.name}
        typeHint="Type a name or phone number."
        emptyText={`No ${label.toLowerCase()} found.`}
        action={
          create
            ? {
                label: (query) => (query ? `Add "${query}"` : `Add new ${noun}`),
                onSelect: (query) => setDraft(draftFrom(query)),
              }
            : undefined
        }
        renderItem={(party) => {
          const tag = badge?.(party);
          return (
            <>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate">{party.name}</span>
                {party.phone ? <span className="truncate text-xs text-muted-foreground">{party.phone}</span> : null}
              </span>
              {tag ? (
                <Badge variant="secondary" className="shrink-0">
                  {tag}
                </Badge>
              ) : null}
            </>
          );
        }}
      />
      {draft && create ? (
        <QuickAddDialog
          noun={noun}
          draft={draft}
          create={create}
          onCreated={onSelect}
          onClose={() => setDraft(null)}
          onClosed={() => triggerRef.current?.focus()}
        />
      ) : null}
    </>
  );
}

/** Fuzzy supplier picker; `create` adds a quick-add dialog. */
export function SupplierCombobox(props: PartyComboboxProps<SupplierOption>) {
  return <PartyCombobox {...props} noun="supplier" label="Suppliers" />;
}

/** Customer picker (walk-in included) with optional quick-add for the counter. */
export function CustomerCombobox(props: PartyComboboxProps<CustomerOption>) {
  return (
    <PartyCombobox
      {...props}
      noun="customer"
      label="Customers"
      badge={(customer) => (customer.isWalkIn ? "Walk-in" : customer.creditEnabled ? "Credit" : null)}
    />
  );
}
