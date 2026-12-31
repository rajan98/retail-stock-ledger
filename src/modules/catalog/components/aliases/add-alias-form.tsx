"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { FormError, TextField } from "@/components/shared/form/form-fields";
import { Button } from "@/components/ui/button";
import { addAliasAction } from "../../alias-actions";

/** Adds another name to an item. */
export function AddAliasForm({ orgSlug, itemId }: { orgSlug: string; itemId: string }) {
  const [alias, setAlias] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          setError(null);
          const result = await addAliasAction({ orgSlug }, { itemId, alias });
          if (!result.ok) {
            setError(result.error.fieldErrors?.alias?.[0] ?? result.error.message);
            return;
          }
          setAlias("");
          toast.success("Alias added.");
        });
      }}
    >
      <div className="flex items-end gap-2">
        <TextField
          id="new-alias"
          label="Add another name"
          value={alias}
          maxLength={200}
          required
          autoComplete="off"
          onChange={(event) => setAlias(event.target.value)}
        />
        <Button type="submit" disabled={pending || !alias.trim()}>
          {pending ? "Adding…" : "Add"}
        </Button>
      </div>
      <FormError message={error} />
    </form>
  );
}
