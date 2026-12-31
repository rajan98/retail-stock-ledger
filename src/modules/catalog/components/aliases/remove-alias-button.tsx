"use client";

import { XIcon } from "lucide-react";
import { useState } from "react";
import { ActionConfirmDialog } from "@/components/shared/action-confirm-dialog";
import { Button } from "@/components/ui/button";
import { removeAliasAction } from "../../alias-actions";

type Props = { orgSlug: string; itemId: string; id: string; alias: string };

export function RemoveAliasButton({ orgSlug, itemId, id, alias }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${alias}`} onClick={() => setOpen(true)}>
        <XIcon />
      </Button>
      {open ? (
        <ActionConfirmDialog
          title="Remove this alias?"
          description={`Search will no longer find the item as "${alias}".`}
          confirmLabel="Remove"
          destructive
          action={() => removeAliasAction({ orgSlug }, { itemId, id })}
          successMessage="Alias removed."
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
