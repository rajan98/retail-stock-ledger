"use client";

import { DocumentActionsBar } from "@/components/shared/document/actions-bar";
import type { DocStatus } from "@/core/db/columns";
import { cancelAdjustmentAction, deleteAdjustmentAction, postAdjustmentAction } from "../../adjustment-actions";

export type AdjustmentActionsProps = {
  tenant: { orgSlug: string; storeCode: string };
  document: { id: string; version: number; status: DocStatus };
  /** The adjustments list. */
  basePath: string;
};

/** The document actions bar bound to one adjustment. */
export function AdjustmentActions({ tenant, document, basePath }: AdjustmentActionsProps) {
  const { id, version, status } = document;
  return (
    <DocumentActionsBar
      status={status}
      onPost={(confirmNegative) => postAdjustmentAction(tenant, { id, version, confirmNegative })}
      onCancel={(reason, confirmNegative) => cancelAdjustmentAction(tenant, { id, version, reason, confirmNegative })}
      onDelete={() => deleteAdjustmentAction(tenant, { id, version })}
      deletedHref={basePath}
      editHref={`${basePath}/${id}?edit=1`}
    />
  );
}
