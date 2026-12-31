"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { clearOwnerPinAction } from "../actions";
import type { OwnerPinItem } from "../types";
import { FormError } from "@/components/shared/form/form-fields";

/** Owners of the organization and whether they set a restricted-view PIN; a forgotten one can be cleared. */
export function OwnerPinList({ orgId, owners }: { orgId: string; owners: OwnerPinItem[] }) {
  const [target, setTarget] = useState<OwnerPinItem | null>(null);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setTarget(null);
    setError(null);
  };

  const confirm = async () => {
    if (!target) return true;
    setError(null);
    const result = await clearOwnerPinAction({ orgId, userId: target.userId });
    if (!result.ok) {
      setError(result.error.message);
      toast.error(result.error.message);
      return false;
    }
    toast.success("Owner PIN cleared.");
    return true;
  };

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
      <ConfirmDialog
        open={target !== null}
        onOpenChange={(open) => !open && close()}
        title={`Clear the PIN of ${target?.name ?? "this owner"}?`}
        description="Open restricted views are locked at once. The owner sets a new PIN from their own account. This is recorded in the audit log."
        confirmLabel="Clear PIN"
        destructive
        onConfirm={confirm}
      >
        <FormError message={error} />
      </ConfirmDialog>
    </>
  );
}
