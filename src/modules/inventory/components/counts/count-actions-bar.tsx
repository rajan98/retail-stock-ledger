"use client";

import { DocumentActionsBar } from "@/components/shared/document/actions-bar";
import type { DocStatus } from "@/core/db/columns";
import { cancelCountAction, deleteCountAction, postCountAction } from "../../count-actions";

export type CountActionsBarProps = {
  tenant: { orgSlug: string; storeCode: string };
  id: string;
  /** The version the page shows: posting a count changed since then fails. */
  version: number;
  status: DocStatus;
  countsPath: string;
};

/** Post, cancel and delete of a stock count (needs `stock.adjust`). */
export function CountActionsBar({ tenant, id, version, status, countsPath }: CountActionsBarProps) {
  return (
    <DocumentActionsBar
      status={status}
      onPost={(confirmNegative) => postCountAction(tenant, { id, version, confirmNegative })}
      onCancel={(reason, confirmNegative) => cancelCountAction(tenant, { id, version, reason, confirmNegative })}
      onDelete={() => deleteCountAction(tenant, { id, version })}
      deletedHref={countsPath}
    />
  );
}
