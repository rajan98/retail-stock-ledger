"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useWatch } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { MIN_PASSWORD_LENGTH } from "@/core/auth/password";
import { defaultEntitlements } from "@/core/entitlements/registry";
import { GST_REGISTRATION_TYPES } from "@/core/tenancy/types";
import { useActionForm } from "@/hooks/use-action-form";
import { GST_TYPE_LABELS } from "@/modules/tenancy/types";
import { organizationCreateSchema, slugFromName, stateWithoutGstin } from "@/modules/tenancy/validators";
import { createOrganizationAction } from "../actions";
import { EntitlementFields, entitlementItems } from "./entitlement-fields";
import { FormError, FormField } from "@/components/shared/form/form-fields";

type Values = z.input<typeof organizationCreateSchema>;
type FirstStore = NonNullable<Values["firstStore"]>;

const EMPTY_STORE: FirstStore = {
  code: "main",
  name: "",
  docPrefix: "",
  gstRegistrationType: "unregistered",
  gstin: "",
  city: "",
};

const labelled = (id: string, error?: { message?: string }) => ({ id, "aria-invalid": Boolean(error) });

/** Onboarding: profile, plan, entitlements, an optional first store and the owner account. */
export function CreateOrganizationForm() {
  const router = useRouter();
  // The web address follows the name until it is edited by hand.
  const [slugEdited, setSlugEdited] = useState(false);
  const { form, onSubmit, pending, formError } = useActionForm({
    schema: organizationCreateSchema,
    action: createOrganizationAction,
    defaultValues: {
      name: "",
      slug: "",
      legalName: "",
      gstin: "",
      phone: "",
      email: "",
      address: "",
      notes: "",
      status: "trial",
      trialEndsAt: "",
      entitlements: entitlementItems(defaultEntitlements()),
      firstStore: EMPTY_STORE,
      owner: { name: "", email: "", password: "" },
    },
    onSuccess: ({ orgId, owner }) => {
      let message = "Organization created.";
      if (owner.passwordReplaced) {
        message += " The owner already had an account: a new password is set and they are signed out everywhere.";
      } else if (owner.existingAccount) {
        message += " Your own account is its owner; your password is unchanged.";
      }
      toast.success(message);
      router.push(`/platform/orgs/${orgId}`);
    },
  });
  const { errors, isSubmitted } = form.formState;
  const [status, items, firstStore] = useWatch({
    control: form.control,
    name: ["status", "entitlements", "firstStore"],
  });
  const registered = Boolean(firstStore) && firstStore?.gstRegistrationType !== "unregistered";

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="max-w-3xl">
      <FieldGroup className="gap-8">
        <FormError message={formError} />

        <FieldSet>
          <FieldLegend>Organization</FieldLegend>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="org-name" label="Name" error={errors.name}>
              <Input
                {...labelled("org-name", errors.name)}
                {...form.register("name", {
                  onChange: (event) => {
                    const name = String(event.target.value);
                    if (!slugEdited) form.setValue("slug", name.trim() ? slugFromName(name) : "");
                  },
                })}
              />
            </FormField>
            <FormField
              id="org-slug"
              label="Web address"
              error={errors.slug}
              description="The part after /app/. Filled from the name."
            >
              <Input
                {...labelled("org-slug", errors.slug)}
                autoCapitalize="none"
                spellCheck={false}
                maxLength={50}
                {...form.register("slug", { onChange: (event) => setSlugEdited(Boolean(event.target.value)) })}
              />
            </FormField>
            <FormField id="org-legal-name" label="Legal name" error={errors.legalName}>
              <Input {...labelled("org-legal-name", errors.legalName)} {...form.register("legalName")} />
            </FormField>
            <FormField id="org-gstin" label="GSTIN" error={errors.gstin}>
              <Input {...labelled("org-gstin", errors.gstin)} maxLength={15} {...form.register("gstin")} />
            </FormField>
            <FormField id="org-phone" label="Phone" error={errors.phone}>
              <Input {...labelled("org-phone", errors.phone)} type="tel" {...form.register("phone")} />
            </FormField>
            <FormField id="org-email" label="Contact email" error={errors.email}>
              <Input {...labelled("org-email", errors.email)} type="email" {...form.register("email")} />
            </FormField>
          </div>
          <FormField id="org-address" label="Address" error={errors.address}>
            <Textarea {...labelled("org-address", errors.address)} {...form.register("address")} />
          </FormField>
          <FormField
            id="org-notes"
            label="Platform notes"
            error={errors.notes}
            description="Only the platform administrator sees these."
          >
            <Textarea {...labelled("org-notes", errors.notes)} {...form.register("notes")} />
          </FormField>
        </FieldSet>

        <FieldSet>
          <FieldLegend>Status</FieldLegend>
          <div className="grid gap-4 sm:grid-cols-2">
            <Controller
              control={form.control}
              name="status"
              render={({ field }) => (
                <FormField id="org-status" label="Status" error={errors.status}>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="org-status" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="trial">Trial</SelectItem>
                      <SelectItem value="active">Active</SelectItem>
                    </SelectContent>
                  </Select>
                </FormField>
              )}
            />
            {status === "trial" ? (
              <FormField id="org-trial-ends" label="Trial ends on" error={errors.trialEndsAt}>
                <Input
                  {...labelled("org-trial-ends", errors.trialEndsAt)}
                  type="date"
                  {...form.register("trialEndsAt")}
                />
              </FormField>
            ) : null}
          </div>
        </FieldSet>

        <FieldSet>
          <FieldLegend>Limits and features</FieldLegend>
          <EntitlementFields
            items={items ?? []}
            onChange={(index, value) =>
              form.setValue(`entitlements.${index}.value`, value, { shouldValidate: isSubmitted })
            }
            errorOf={(index) => errors.entitlements?.[index]?.value}
          />
        </FieldSet>

        <FieldSet>
          <FieldLegend>First store</FieldLegend>
          <Field orientation="horizontal">
            <Checkbox
              id="with-store"
              checked={Boolean(firstStore)}
              onCheckedChange={(checked) => {
                form.setValue("firstStore", checked === true ? EMPTY_STORE : null);
                form.clearErrors("firstStore");
              }}
            />
            <FieldLabel htmlFor="with-store">Create the first store now</FieldLabel>
          </Field>
          {firstStore ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField id="store-name" label="Store name" error={errors.firstStore?.name}>
                  <Input {...labelled("store-name", errors.firstStore?.name)} {...form.register("firstStore.name")} />
                </FormField>
                <FormField
                  id="store-code"
                  label="Store code"
                  error={errors.firstStore?.code}
                  description="Used in web addresses, e.g. main-road."
                >
                  <Input
                    {...labelled("store-code", errors.firstStore?.code)}
                    autoCapitalize="none"
                    spellCheck={false}
                    maxLength={32}
                    {...form.register("firstStore.code")}
                  />
                </FormField>
                <FormField
                  id="store-prefix"
                  label="Document prefix"
                  error={errors.firstStore?.docPrefix}
                  description="1 to 6 letters or numbers, used in bill numbers."
                >
                  <Input
                    {...labelled("store-prefix", errors.firstStore?.docPrefix)}
                    autoCapitalize="characters"
                    spellCheck={false}
                    maxLength={6}
                    {...form.register("firstStore.docPrefix")}
                  />
                </FormField>
                <FormField id="store-city" label="City" error={errors.firstStore?.city}>
                  <Input {...labelled("store-city", errors.firstStore?.city)} {...form.register("firstStore.city")} />
                </FormField>
                <Controller
                  control={form.control}
                  name="firstStore.gstRegistrationType"
                  render={({ field }) => (
                    <FormField
                      id="store-gst-type"
                      label="GST registration"
                      error={errors.firstStore?.gstRegistrationType}
                    >
                      <Select
                        value={field.value}
                        onValueChange={(value) => {
                          field.onChange(value);
                          if (value !== "unregistered") return;
                          const { gstin, stateCode } = form.getValues("firstStore") ?? {};
                          form.setValue("firstStore.stateCode", stateWithoutGstin(gstin, stateCode));
                          form.setValue("firstStore.gstin", "");
                          form.clearErrors(["firstStore.gstin", "firstStore.stateCode"]);
                        }}
                      >
                        <SelectTrigger id="store-gst-type" className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {GST_REGISTRATION_TYPES.map((type) => (
                            <SelectItem key={type} value={type}>
                              {GST_TYPE_LABELS[type]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </FormField>
                  )}
                />
                {registered ? (
                  <FormField id="store-gstin" label="Store GSTIN" error={errors.firstStore?.gstin}>
                    <Input
                      {...labelled("store-gstin", errors.firstStore?.gstin)}
                      autoCapitalize="characters"
                      spellCheck={false}
                      maxLength={15}
                      {...form.register("firstStore.gstin")}
                    />
                  </FormField>
                ) : null}
              </div>
              <p className="text-sm text-muted-foreground">Address, invoice and bank details can be added later.</p>
            </>
          ) : null}
        </FieldSet>

        <FieldSet>
          <FieldLegend>Owner account</FieldLegend>
          <p className="text-sm text-muted-foreground">
            No email is sent: tell the owner their password in person. An email that already has an account is added
            with the new password you enter: a new password is set and the user is signed out everywhere. The name is
            unchanged. Your own account keeps its password.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="owner-name" label="Owner name" error={errors.owner?.name}>
              <Input
                {...labelled("owner-name", errors.owner?.name)}
                autoComplete="off"
                {...form.register("owner.name")}
              />
            </FormField>
            <FormField id="owner-email" label="Owner email" error={errors.owner?.email}>
              <Input
                {...labelled("owner-email", errors.owner?.email)}
                type="email"
                autoComplete="off"
                {...form.register("owner.email")}
              />
            </FormField>
            <FormField
              id="owner-password"
              label="Owner password"
              error={errors.owner?.password}
              description={`At least ${MIN_PASSWORD_LENGTH} characters. Required for an existing account too.`}
            >
              <Input
                {...labelled("owner-password", errors.owner?.password)}
                type="password"
                autoComplete="new-password"
                {...form.register("owner.password")}
              />
            </FormField>
          </div>
        </FieldSet>

        <Button type="submit" disabled={pending} className="self-start">
          {pending ? "Creating…" : "Create organization"}
        </Button>
      </FieldGroup>
    </form>
  );
}
