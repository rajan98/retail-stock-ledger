"use client";

import { useState, type ReactNode } from "react";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { FormError, TextAreaField } from "@/components/shared/form/form-fields";

export type CancelReasonDialogProps = {
  title: string;
  description: ReactNode;
  confirmLabel: string;
  /** The last failure of `onConfirm`. */
  error: string | null;
  /** Gets the trimmed reason; return false to keep the dialog open. */
  onConfirm: (reason: string) => unknown;
  onClose: () => void;
};

/** Cancels a posted record after asking why. Mount only while open, so every opening starts empty. */
export function CancelReasonDialog({
  title,
  description,
  confirmLabel,
  error,
  onConfirm,
  onClose,
}: CancelReasonDialogProps) {
  const [reason, setReason] = useState("");
  const [missing, setMissing] = useState(false);

  return (
    <ConfirmDialog
      title={title}
      description={description}
      confirmLabel={confirmLabel}
      cancelLabel="Keep it"
      destructive
      open
      onOpenChange={(open) => !open && onClose()}
      onConfirm={() => {
        const text = reason.trim();
        setMissing(!text);
        return text ? onConfirm(text) : false;
      }}
    >
      <TextAreaField
        id="cancel-reason"
        label="Reason"
        required
        maxLength={200}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
      <FormError message={missing ? "Enter a reason." : error} />
    </ConfirmDialog>
  );
}
