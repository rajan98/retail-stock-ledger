"use client";

import { useState } from "react";
import { ActionConfirmDialog } from "@/components/shared/action-confirm-dialog";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/core/errors";

export type ItemActiveButtonProps = {
  item: { id: string; name: string; isActive: boolean };
  onSetActive: (values: { id: string; isActive: boolean }) => Promise<ActionResult<unknown>>;
};

/** Deactivate or activate button of the item page. */
export function ItemActiveButton({ item, onSetActive }: ItemActiveButtonProps) {
  const [open, setOpen] = useState(false);
  const verb = item.isActive ? "Deactivate" : "Activate";
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        {verb}
      </Button>
      {open ? (
        <ActionConfirmDialog
          title={`${verb} ${item.name}?`}
          description={
            item.isActive
              ? "The item is hidden from sales and search. Its records are kept and you can activate it again."
              : "The item can be bought and sold again."
          }
          confirmLabel={verb}
          destructive={item.isActive}
          action={() => onSetActive({ id: item.id, isActive: !item.isActive })}
          successMessage={item.isActive ? "Item deactivated." : "Item activated."}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
