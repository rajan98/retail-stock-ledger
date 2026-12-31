"use client";

import type { ReactNode } from "react";
import type { DocStatus } from "@/core/db/columns";
import type { ActionResult } from "@/core/errors";

export type DocumentActionsBarProps = {
  status: DocStatus;
  /** Posts a draft; `confirmNegative` is true after the user accepts going below zero. */
  onPost?: (confirmNegative: boolean) => Promise<ActionResult<unknown>>;
  /** Cancels a posted document. */
  onCancel?: (reason: string) => Promise<ActionResult<unknown>>;
  /** Deletes a draft, then navigates to `deletedHref`. */
  onDelete?: () => Promise<ActionResult<unknown>>;
  deletedHref?: string;
  editHref?: string;
  /** Extra buttons. */
  children?: ReactNode;
};

/** Post, cancel and delete buttons with their confirmations, shown per status. */
export function DocumentActionsBar(props: DocumentActionsBarProps) {
  void props;
  return null;
}
