import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import type { AuditEntry } from "@/core/audit/queries";

/** History of a document; render only for viewers with `audit.view`. */
export function AuditTab({ entries, timeZone }: { entries: AuditEntry[]; timeZone: string }) {
  if (entries.length === 0) return <EmptyState title="No history yet" />;
  return (
    <ol className="flex flex-col divide-y rounded-lg border">
      {entries.map((entry) => (
        <li key={entry.id} className="flex flex-col gap-1 p-3 text-sm sm:flex-row sm:justify-between sm:gap-4">
          <p>{entry.summary}</p>
          <p className="shrink-0 text-muted-foreground">
            {entry.actorName ?? "System"} · <DateText value={entry.createdAt} timeZone={timeZone} withTime />
          </p>
        </li>
      ))}
    </ol>
  );
}
