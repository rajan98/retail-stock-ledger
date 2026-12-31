import type { ReactNode } from "react";
import { StatusBadge } from "@/components/shared/status-badge";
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
export function DocumentStatusHeader({ title, number, status, meta, cancelReason }: DocumentStatusHeaderProps) {
  return (
    <section aria-label={title} className="mb-4 flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold">
          {title} <span className="tabular-nums">{number ?? "(draft)"}</span>
        </h2>
        <StatusBadge status={status} />
      </div>
      {meta.length > 0 ? (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:flex sm:flex-wrap">
          {meta.map((entry) => (
            <div key={entry.label}>
              <dt className="text-muted-foreground">{entry.label}</dt>
              <dd className="font-medium">{entry.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {status === "cancelled" && cancelReason ? (
        <p className="text-sm text-destructive">Cancelled: {cancelReason}</p>
      ) : null}
    </section>
  );
}
