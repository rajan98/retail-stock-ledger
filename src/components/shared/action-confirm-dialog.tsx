"use client";

import { useState } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/core/errors";
import { ConfirmDialog, type ConfirmDialogProps } from "./confirm-dialog";
import { FormError } from "./form/form-fields";

export type ActionConfirmDialogProps = Pick<
  ConfirmDialogProps,
  "title" | "description" | "confirmLabel" | "destructive"
> & {
  action: () => Promise<ActionResult<unknown>>;
  successMessage: string;
  onClose: () => void;
};

/**
 * Confirms and runs a server action: a toast on success; on failure the dialog stays open and shows the error.
 * Mount only while open, so every opening starts without an old error.
 */
export function ActionConfirmDialog({ action, successMessage, onClose, ...dialog }: ActionConfirmDialogProps) {
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    setError(null);
    const result = await action();
    if (!result.ok) {
      setError(result.error.message);
      toast.error(result.error.message);
      return false;
    }
    toast.success(successMessage);
    return true;
  };

  return (
    <ConfirmDialog {...dialog} open onOpenChange={(open) => !open && onClose()} onConfirm={confirm}>
      <FormError message={error} />
    </ConfirmDialog>
  );
}
