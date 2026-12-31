"use client";

// Restricted views in the top bar (spec 11 §1-2). The view and grant live on the server only: nothing is kept
// in the URL or browser storage. The server authorizes every request; this component labels and refreshes.
import { LockIcon, LockOpenIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useEffectEvent, useState } from "react";
import { useController } from "react-hook-form";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { UNLOCKED_VIEWS, type UnlockedView } from "@/core/auth/types";
import { useActionForm } from "@/hooks/use-action-form";
import { useStoreContext } from "@/hooks/use-store-context";
import {
  getLedgerStatusAction,
  lockLedgerAction,
  setOwnerPinAction,
  switchLedgerViewAction,
  unlockLedgerAction,
} from "@/modules/tenancy/ledger-actions";
import { ownerPinSchema, PIN_LENGTH, unlockSchema, type LedgerStatus } from "@/modules/tenancy/ledger-validators";

type Tenant = { orgSlug: string; storeCode?: string };
type Shown = { tenant: Tenant; status: LedgerStatus; deadline: number };

const VIEW_LABELS: Record<UnlockedView, string> = {
  internal: "Internal entries",
  consolidated: "Consolidated (all entries)",
};

/** Memory of this tab only: the unlocked view it last showed. Gone on reload; never persisted. */
let unlocked: { tenant: Tenant; view: UnlockedView } | null = null;

const sameScope = (a: Tenant, b: Tenant) => a.orgSlug === b.orgSlug && a.storeCode === b.storeCode;

// A full reload drops all client state and the router cache, so no unlocked page can be shown again.
const reload = () => window.location.reload();

const toShown = (tenant: Tenant, status: LedgerStatus): Shown => {
  if (status.view !== "authorized") unlocked = { tenant, view: status.view };
  return { tenant, status, deadline: Date.now() + status.secondsLeft * 1000 };
};

const remaining = (deadline: number) => Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** Owner-only "Unlock restricted views", the labelled view selector, time left and "Lock now". */
export function LedgerViewSwitcher() {
  const { org, store, role, entitlements } = useStoreContext();
  const pathname = usePathname();
  // Grants exist per store page and for the overview; other organization pages have no entry view to pick.
  const scoped = store !== null || pathname === `/app/${org.slug}/overview`;
  const available = role === "owner" && entitlements["ledger.internal"];
  const tenant: Tenant = { orgSlug: org.slug, storeCode: store?.code };

  const [shown, setShown] = useState<Shown | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const current = scoped && shown && sameScope(shown.tenant, tenant) ? shown : null;
  const elevated = shown !== null && shown.status.view !== "authorized";

  const refresh = async () => {
    if (!scoped || !available) return;
    const result = await getLedgerStatusAction(tenant);
    const before = unlocked && sameScope(unlocked.tenant, tenant) ? unlocked.view : (current?.status.view ?? undefined);
    // Revoked, expired or changed elsewhere: the page on screen no longer matches, so render it again.
    if (before && (!result.ok || result.data.view !== before)) return reload();
    if (result.ok) setShown(toShown(tenant, result.data));
  };

  // On every navigation: leaving the unlocked store or overview revokes the grant; otherwise ask again.
  const onNavigate = useEffectEvent(async () => {
    if (!scoped) return;
    if (unlocked && !sameScope(unlocked.tenant, tenant)) {
      unlocked = null;
      await lockLedgerAction(tenant).finally(reload);
      return;
    }
    await refresh();
  });
  useEffect(() => {
    const timer = window.setTimeout(() => void onNavigate());
    return () => window.clearTimeout(timer);
  }, [pathname]);

  const onRestore = useEffectEvent(() => {
    if (document.visibilityState !== "visible") return;
    if (elevated && remaining(shown.deadline) === 0) reload();
    else void refresh();
  });
  useEffect(() => {
    const visible = () => onRestore();
    // A page restored from the back/forward cache may still show unlocked content.
    const restored = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      if (unlocked) reload();
      else onRestore();
    };
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("pageshow", restored);
    return () => {
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("pageshow", restored);
    };
  }, []);

  const deadline = elevated ? shown.deadline : null;
  useEffect(() => {
    if (deadline === null) return;
    const tick = () => {
      const left = remaining(deadline);
      setSecondsLeft(left);
      if (left === 0) reload();
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [deadline]);

  if (!available || !current) return null;
  const view = current.status.view;

  const lockNow = async () => {
    setBusy(true);
    const result = await lockLedgerAction(tenant);
    if (result.ok) {
      unlocked = null;
      return reload();
    }
    setBusy(false);
    toast.error(result.error.message);
  };

  const switchView = async (next: string) => {
    setBusy(true);
    const result = await switchLedgerViewAction(tenant, { view: next as UnlockedView });
    setBusy(false);
    if (!result.ok || result.data.view === "authorized") return reload();
    setShown(toShown(tenant, result.data));
  };

  if (view === "authorized") {
    return (
      <>
        <Button variant="ghost" aria-label="Unlock restricted views" onClick={() => setDialogOpen(true)}>
          <LockOpenIcon />
          <span className="hidden xl:inline">Unlock restricted views</span>
        </Button>
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          {/* Closed content is unmounted, so typed PINs and passwords are dropped. */}
          <DialogContent>
            <UnlockDialogBody
              tenant={tenant}
              hasPin={current.status.hasPin}
              onPinSaved={() => setShown(toShown(tenant, { ...current.status, hasPin: true }))}
              onUnlocked={(status) => {
                setDialogOpen(false);
                setShown(toShown(tenant, status));
              }}
            />
          </DialogContent>
        </Dialog>
      </>
    );
  }

  return (
    <div role="group" aria-label="Restricted view" className="flex min-w-0 items-center gap-1">
      <Select value={view} onValueChange={switchView} disabled={busy}>
        <SelectTrigger aria-label="Entry view" className="min-w-0 border-primary font-medium">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {UNLOCKED_VIEWS.map((v) => (
            <SelectItem key={v} value={v}>
              {VIEW_LABELS[v]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <span className="text-xs text-muted-foreground tabular-nums" title="Time left before the view locks">
        <span className="sr-only">Locks in </span>
        {clock(secondsLeft)}
      </span>
      <Button variant="outline" aria-label="Lock now" disabled={busy} onClick={lockNow}>
        <LockIcon />
        <span className="hidden sm:inline">Lock now</span>
      </Button>
    </div>
  );
}

type DialogBodyProps = {
  tenant: Tenant;
  hasPin: boolean;
  onPinSaved: () => void;
  onUnlocked: (status: LedgerStatus) => void;
};

function UnlockDialogBody({ tenant, hasPin, onPinSaved, onUnlocked }: DialogBodyProps) {
  const [changing, setChanging] = useState(false);
  const settingPin = !hasPin || changing;
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {!hasPin ? "Set up your PIN" : changing ? "Change your PIN" : "Unlock restricted views"}
        </DialogTitle>
        <DialogDescription>
          {settingPin
            ? `Your own ${PIN_LENGTH}-digit PIN, separate from your password. A forgotten PIN can only be cleared by the platform administrator.`
            : "Enter your PIN. The view locks again after 10 minutes."}
        </DialogDescription>
      </DialogHeader>
      {settingPin ? (
        <PinForm
          tenant={tenant}
          hasPin={hasPin}
          onSaved={() => {
            setChanging(false);
            onPinSaved();
          }}
        />
      ) : (
        <>
          <UnlockForm tenant={tenant} onUnlocked={onUnlocked} />
          <Button variant="link" className="justify-self-start px-0" onClick={() => setChanging(true)}>
            Change PIN
          </Button>
        </>
      )}
    </>
  );
}

const pinInputProps = {
  type: "password",
  inputMode: "numeric",
  autoComplete: "off",
  maxLength: PIN_LENGTH,
} as const;

function UnlockForm({ tenant, onUnlocked }: { tenant: Tenant; onUnlocked: (status: LedgerStatus) => void }) {
  const { form, onSubmit, pending, formError } = useActionForm({
    schema: unlockSchema,
    action: (values) => unlockLedgerAction(tenant, values),
    defaultValues: { pin: "", view: "internal" as UnlockedView },
    onSuccess: onUnlocked,
  });
  const { field: view } = useController({ control: form.control, name: "view" });
  const { errors } = form.formState;

  return (
    // method="post" keeps the PIN out of the URL if the form is submitted before hydration.
    <form method="post" onSubmit={onSubmit} noValidate>
      <FieldGroup>
        <FormError message={formError} />
        <Field data-invalid={Boolean(errors.pin)}>
          <FieldLabel htmlFor="ledger-pin">PIN</FieldLabel>
          <Input id="ledger-pin" {...pinInputProps} aria-invalid={Boolean(errors.pin)} {...form.register("pin")} />
          <FieldError errors={[errors.pin]} />
        </Field>
        <FieldSet>
          <FieldLegend variant="label">View</FieldLegend>
          <RadioGroup value={view.value} onValueChange={view.onChange}>
            {UNLOCKED_VIEWS.map((v) => (
              <Field key={v} orientation="horizontal">
                <RadioGroupItem id={`ledger-view-${v}`} value={v} />
                <FieldLabel htmlFor={`ledger-view-${v}`}>{VIEW_LABELS[v]}</FieldLabel>
              </Field>
            ))}
          </RadioGroup>
        </FieldSet>
        <Button type="submit" disabled={pending}>
          {pending ? "Checking…" : "Unlock"}
        </Button>
      </FieldGroup>
    </form>
  );
}

const PIN_FIELDS = [
  { name: "password", label: "Account password" },
  { name: "currentPin", label: "Current PIN" },
  { name: "newPin", label: "New PIN" },
  { name: "confirmPin", label: "Repeat new PIN" },
] as const;

function PinForm({ tenant, hasPin, onSaved }: { tenant: Tenant; hasPin: boolean; onSaved: () => void }) {
  const { form, onSubmit, pending, formError } = useActionForm({
    schema: ownerPinSchema,
    action: (values) => setOwnerPinAction(tenant, values),
    defaultValues: { password: "", currentPin: "", newPin: "", confirmPin: "" },
    successMessage: "PIN saved.",
    onSuccess: onSaved,
  });
  const { errors } = form.formState;

  return (
    <form method="post" onSubmit={onSubmit} noValidate>
      <FieldGroup>
        <FormError message={formError} />
        {PIN_FIELDS.filter((f) => hasPin || f.name !== "currentPin").map(({ name, label }) => (
          <Field key={name} data-invalid={Boolean(errors[name])}>
            <FieldLabel htmlFor={`ledger-${name}`}>{label}</FieldLabel>
            <Input
              id={`ledger-${name}`}
              {...(name === "password"
                ? ({ type: "password", autoComplete: "current-password" } as const)
                : pinInputProps)}
              aria-invalid={Boolean(errors[name])}
              {...form.register(name)}
            />
            <FieldError errors={[errors[name]]} />
          </Field>
        ))}
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save PIN"}
        </Button>
      </FieldGroup>
    </form>
  );
}

function FormError({ message }: { message: string | null }) {
  return message ? (
    <Alert variant="destructive">
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  ) : null;
}
