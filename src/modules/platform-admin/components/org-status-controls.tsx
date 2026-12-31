"use client";

import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { ActionResult } from "@/core/errors";
import type { OrgStatus } from "@/core/tenancy/types";
import { organizationStatusSchema } from "@/modules/tenancy/validators";
import type { z } from "zod";
import { FormError, FormField } from "@/components/shared/form/form-fields";

type Values = z.input<typeof organizationStatusSchema>;

type Change = {
  status: OrgStatus;
  button: string;
  title: string;
  description: ReactNode;
  destructive?: boolean;
};

function changesFor(current: OrgStatus): Change[] {
  const trial: Change = {
    status: "trial",
    button: current === "trial" ? "Change trial end" : "Set to trial",
    title: "Set a trial period",
    description: "Full access until the trial end date is reviewed.",
  };
  const activate: Change = {
    status: "active",
    button: current === "suspended" ? "Reactivate" : "Mark active",
    title: current === "suspended" ? "Reactivate organization" : "Mark as active",
    description: "Members get full access.",
  };
  const suspend: Change = {
    status: "suspended",
    button: "Suspend",
    title: "Suspend organization",
    description: "Members can still sign in and read their data, but cannot change anything.",
    destructive: true,
  };
  return [trial, ...(current === "active" ? [] : [activate]), ...(current === "suspended" ? [] : [suspend])];
}

/** Suspend, reactivate, activate or set a trial, each with a reason. The server action is passed in. */
export function OrgStatusControls({
  status,
  onChangeStatus,
}: {
  status: OrgStatus;
  onChangeStatus: (values: Values) => Promise<ActionResult<unknown>>;
}) {
  const [target, setTarget] = useState<Change | null>(null);
  const [reason, setReason] = useState("");
  const [trialEndsAt, setTrialEndsAt] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const open = (change: Change) => {
    setReason("");
    setTrialEndsAt("");
    setErrors({});
    setFormError(null);
    setTarget(change);
  };

  const confirm = async () => {
    if (!target) return true;
    const values: Values = { status: target.status, reason, trialEndsAt };
    const parsed = organizationStatusSchema.safeParse(values);
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [i.path.join("."), i.message])));
      return false;
    }
    setErrors({});
    setFormError(null);
    const result = await onChangeStatus(values);
    if (!result.ok) {
      setFormError(result.error.message);
      toast.error(result.error.message);
      return false;
    }
    toast.success("Status updated.");
    return true;
  };

  const errorOf = (key: string) => (errors[key] ? { message: errors[key] } : undefined);

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {changesFor(status).map((change) => (
          <Button
            key={change.status}
            variant={change.destructive ? "destructive" : "outline"}
            onClick={() => open(change)}
          >
            {change.button}
          </Button>
        ))}
      </div>
      <ConfirmDialog
        open={target !== null}
        onOpenChange={(next) => !next && setTarget(null)}
        title={target?.title ?? "Change status"}
        description={target?.description}
        confirmLabel={target?.button}
        destructive={target?.destructive}
        onConfirm={confirm}
      >
        <FieldGroup>
          <FormError message={formError} />
          {target?.status === "trial" ? (
            <FormField id="status-trial-ends" label="Trial ends on" error={errorOf("trialEndsAt")}>
              <Input
                id="status-trial-ends"
                type="date"
                aria-invalid={Boolean(errors.trialEndsAt)}
                value={trialEndsAt}
                onChange={(event) => setTrialEndsAt(event.target.value)}
              />
            </FormField>
          ) : null}
          <FormField
            id="status-reason"
            label="Reason"
            error={errorOf("reason")}
            description="Recorded in the audit log."
          >
            <Textarea
              id="status-reason"
              maxLength={500}
              aria-invalid={Boolean(errors.reason)}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </FormField>
        </FieldGroup>
      </ConfirmDialog>
    </>
  );
}
