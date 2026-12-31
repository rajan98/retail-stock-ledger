"use client";

import { useState } from "react";
import { ActionConfirmDialog } from "@/components/shared/action-confirm-dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { clearOwnerPinAction } from "../actions";
import type { OwnerPinItem } from "../types";

/** Owners of the organization and whether they set a restricted-view PIN; a forgotten one can be cleared. */
export function OwnerPinList({ orgId, owners }: { orgId: string; owners: OwnerPinItem[] }) {
  const [target, setTarget] = useState<OwnerPinItem | null>(null);

  if (owners.length === 0) return <p className="text-sm text-muted-foreground">This organization has no owner.</p>;

  return (
    <>
      <ul className="divide-y rounded-lg border">
        {owners.map((owner) => (
          <li key={owner.userId} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
            <div className="min-w-0">
              <div className="font-medium">{owner.name}</div>
              <div className="truncate text-muted-foreground">{owner.email}</div>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge status={owner.hasPin ? "active" : "inactive"} label={owner.hasPin ? "PIN set" : "No PIN"} />
              {owner.hasPin ? (
                <Button variant="outline" onClick={() => setTarget(owner)}>
                  Clear owner PIN
                </Button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {target ? (
        <ActionConfirmDialog
          title={`Clear the PIN of ${target.name}?`}
          description="Open restricted views are locked at once. The owner sets a new PIN from their own account. This is recorded in the audit log."
          confirmLabel="Clear PIN"
          destructive
          action={() => clearOwnerPinAction({ orgId, userId: target.userId })}
          successMessage="Owner PIN cleared."
          onClose={() => setTarget(null)}
        />
      ) : null}
    </>
  );
}
