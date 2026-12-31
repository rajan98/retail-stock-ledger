import type { ReactNode } from "react";
import type { DocStatus } from "@/core/db/columns";

export type DocumentStatusHeaderProps = {
  /** e.g. "Stock adjustment" */
  title: string;
  /** Null while a draft. */
  number: string | null;
  status: DocStatus;
  meta: { label: string; value: ReactNode }[];
  cancelReason?: string | null;
};

/** Title, number, status and key facts above a document. */
export function DocumentStatusHeader(props: DocumentStatusHeaderProps) {
  void props;
  return null;
}
