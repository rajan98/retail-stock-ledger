"use client";

import { PencilIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { FormError, TextAreaField } from "@/components/shared/form/form-fields";
import { Button } from "@/components/ui/button";
import type { DocStatus } from "@/core/db/columns";
import type { ActionError, ActionResult } from "@/core/errors";
import { formatQty } from "@/core/money";
import type { InsufficientStockDetails } from "@/modules/inventory/types";

export type DocumentActionsBarProps = {
  status: DocStatus;
  /** Posts a draft; `confirmNegative` is true after the user accepts going below zero. */
  onPost?: (confirmNegative: boolean) => Promise<ActionResult<unknown>>;
  /** Cancels a posted document; `confirmNegative` is true after the user accepts going below zero. */
  onCancel?: (reason: string, confirmNegative?: boolean) => Promise<ActionResult<unknown>>;
  /** Deletes a draft, then navigates to `deletedHref`. */
  onDelete?: () => Promise<ActionResult<unknown>>;
  deletedHref?: string;
  editHref?: string;
  /** Extra buttons. */
  children?: ReactNode;
};

type Shortage = { details: InsufficientStockDetails; retry: () => Promise<boolean> };

const shortageOf = (error: ActionError): InsufficientStockDetails | null =>
  error.code === "INSUFFICIENT_STOCK" && error.details ? (error.details as InsufficientStockDetails) : null;

/** Post, cancel and delete buttons with their confirmations, shown per status. */
export function DocumentActionsBar({
  status,
  onPost,
  onCancel,
  onDelete,
  deletedHref,
  editHref,
  children,
}: DocumentActionsBarProps) {
  const router = useRouter();
  const [dialog, setDialog] = useState<"post" | "cancel" | "delete" | null>(null);
  const [shortage, setShortage] = useState<Shortage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  const open = (next: "post" | "cancel" | "delete") => {
    setError(null);
    setReason("");
    setDialog(next);
  };

  /** Runs an action for a dialog; false keeps the dialog open with the error. */
  const run = async (
    action: () => Promise<ActionResult<unknown>>,
    success: string,
    retry?: () => Promise<boolean>,
    done: () => void = () => router.refresh(),
  ): Promise<boolean> => {
    setError(null);
    let result: ActionResult<unknown>;
    try {
      result = await action();
    } catch {
      const message = "Something went wrong. Please try again.";
      setError(message);
      toast.error(message);
      return false;
    }
    if (result.ok) {
      toast.success(success);
      done();
      return true;
    }
    const details = shortageOf(result.error);
    if (details?.canConfirm && retry) {
      setShortage({ details, retry });
      return true;
    }
    setError(result.error.message);
    toast.error(result.error.message);
    return false;
  };

  const post = () =>
    run(
      () => onPost!(false),
      "Posted.",
      () => run(() => onPost!(true), "Posted."),
    );

  const cancel = () => {
    const text = reason.trim();
    if (!text) {
      setError("Enter a reason.");
      return false;
    }
    return run(
      () => onCancel!(text),
      "Cancelled.",
      () => run(() => onCancel!(text, true), "Cancelled."),
    );
  };

  const remove = () =>
    run(
      () => onDelete!(),
      "Draft deleted.",
      undefined,
      () => (deletedHref ? router.push(deletedHref) : router.refresh()),
    );

  const draft = status === "draft";
  const hasButtons =
    Boolean(children) || (draft && Boolean(onPost || onDelete || editHref)) || (status === "posted" && onCancel);
  const closeDialog = (next: boolean) => {
    if (!next) setDialog(null);
  };

  return (
    <>
      {hasButtons ? (
        <div className="flex flex-wrap justify-end gap-2 print:hidden">
          {children}
          {draft && onDelete ? (
            <Button variant="outline" onClick={() => open("delete")}>
              Delete draft
            </Button>
          ) : null}
          {draft && editHref ? (
            <Button variant="outline" asChild>
              <Link href={editHref}>
                <PencilIcon aria-hidden />
                Edit
              </Link>
            </Button>
          ) : null}
          {draft && onPost ? <Button onClick={() => open("post")}>Post</Button> : null}
          {status === "posted" && onCancel ? (
            <Button variant="destructive" onClick={() => open("cancel")}>
              Cancel document
            </Button>
          ) : null}
        </div>
      ) : null}

      {dialog === "post" ? (
        <ConfirmDialog
          title="Post this document?"
          description="Posting changes stock. A posted document cannot be edited, only cancelled."
          confirmLabel="Post"
          open
          onOpenChange={closeDialog}
          onConfirm={post}
        >
          <FormError message={error} />
        </ConfirmDialog>
      ) : null}
      {dialog === "cancel" ? (
        <ConfirmDialog
          title="Cancel this document?"
          description="Its stock changes are reversed. This cannot be undone."
          confirmLabel="Cancel document"
          cancelLabel="Keep it"
          destructive
          open
          onOpenChange={closeDialog}
          onConfirm={cancel}
        >
          <TextAreaField
            id="document-cancel-reason"
            label="Reason"
            required
            maxLength={200}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          <FormError message={error} />
        </ConfirmDialog>
      ) : null}
      {dialog === "delete" ? (
        <ConfirmDialog
          title="Delete this draft?"
          description="The draft is removed. Nothing was posted."
          confirmLabel="Delete draft"
          destructive
          open
          onOpenChange={closeDialog}
          onConfirm={remove}
        >
          <FormError message={error} />
        </ConfirmDialog>
      ) : null}
      {shortage ? (
        <ConfirmDialog
          title="Stock will go below zero"
          description="These items do not have enough stock. Continue anyway?"
          confirmLabel="Continue"
          open
          onOpenChange={(next) => {
            if (!next) setShortage(null);
          }}
          onConfirm={shortage.retry}
        >
          <ul className="flex flex-col gap-1 text-sm">
            {shortage.details.items.map((item) => (
              <li key={item.itemId} className="flex justify-between gap-3">
                <span className="min-w-0 break-words">{item.name}</span>
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  {formatQty(item.available)} on hand, {formatQty(item.requested)} going out
                </span>
              </li>
            ))}
          </ul>
          <FormError message={error} />
        </ConfirmDialog>
      ) : null}
    </>
  );
}
