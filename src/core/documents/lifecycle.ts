// Lifecycle guard shared by every document service (spec 02 §3.1). Client-safe.
import type { DocStatus } from "@/core/db/columns";
import { AppError } from "@/core/errors/app-error";

const ALLOWED: Record<DocStatus, readonly DocStatus[]> = {
  draft: ["posted"],
  posted: ["cancelled"],
  cancelled: [],
};

function reason(from: DocStatus, to: DocStatus, noun: string): string {
  if (from === "cancelled") return `This ${noun} is cancelled and cannot be changed.`;
  if (from === "posted") {
    return to === "posted"
      ? `This ${noun} is already posted.`
      : `A posted ${noun} cannot be edited. Cancel it and create a new one.`;
  }
  return to === "cancelled"
    ? `A draft ${noun} cannot be cancelled. Delete it instead.`
    : `This ${noun} is still a draft.`;
}

/**
 * Allows only draft → posted and posted → cancelled; otherwise throws `INVALID_STATE`.
 * `label` names the document in the message, e.g. `DOC_TYPE_LABELS.purchase_bill`.
 */
export function assertTransition(from: DocStatus, to: DocStatus, label: string): void {
  if (ALLOWED[from].includes(to)) return;
  // "Purchase bill" reads as "purchase bill" inside a sentence; acronyms such as "GST" stay.
  const noun = label.replace(/^[A-Z](?=[a-z])/, (letter) => letter.toLowerCase());
  throw new AppError("INVALID_STATE", reason(from, to, noun));
}
