import type { AuditEntry } from "@/core/audit/queries";

/** History of a document; render only for viewers with `audit.view`. */
export function AuditTab(props: { entries: AuditEntry[]; timeZone: string }) {
  void props;
  return null;
}
