// Tenant tables. They live in core because request-context resolution reads them; modules/tenancy owns the services.
import { sql } from "drizzle-orm";
import { boolean, check, index, primaryKey, text, unique, uuid } from "drizzle-orm/pg-core";
import { users } from "@/core/auth/schema";
import { enumCheck, enumText, id, stdColumns, ts } from "@/core/db/columns";
import { rsl } from "@/core/db/rsl-schema";
import { GST_REGISTRATION_TYPES, MEMBERSHIP_STATUSES, ORG_ROLES, ORG_STATUSES } from "./types";

export const organizations = rsl.table(
  "rsl_organizations",
  {
    id: id(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    legalName: text("legal_name"),
    gstin: text("gstin"),
    phone: text("phone"),
    email: text("email"),
    address: text("address"),
    status: enumText("status", ORG_STATUSES).notNull().default("trial"),
    trialEndsAt: ts("trial_ends_at"),
    notes: text("notes"),
    ...stdColumns(),
  },
  (t) => [
    unique("rsl_uq_organizations_slug").on(t.slug),
    enumCheck("rsl_ck_organizations_status", t.status, ORG_STATUSES),
  ],
);

export const stores = rsl.table(
  "rsl_stores",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    code: text("code").notNull(),
    name: text("name").notNull(),
    legalName: text("legal_name"),
    gstin: text("gstin"),
    gstRegistrationType: enumText("gst_registration_type", GST_REGISTRATION_TYPES).notNull().default("unregistered"),
    stateCode: text("state_code"),
    addressLine1: text("address_line1"),
    addressLine2: text("address_line2"),
    city: text("city"),
    pincode: text("pincode"),
    phone: text("phone"),
    email: text("email"),
    timezone: text("timezone").notNull().default("Asia/Kolkata"),
    docPrefix: text("doc_prefix").notNull(),
    invoiceFooter: text("invoice_footer"),
    bankDetails: text("bank_details"),
    upiId: text("upi_id"),
    logoMediaId: uuid("logo_media_id"),
    isActive: boolean("is_active").notNull().default(true),
    ...stdColumns(),
  },
  (t) => [
    unique("rsl_uq_stores_org_code").on(t.orgId, t.code),
    // Document numbers carry the prefix, so two stores of one organization must not share it (GST).
    unique("rsl_uq_stores_org_doc_prefix").on(t.orgId, t.docPrefix),
    enumCheck("rsl_ck_stores_gst_registration_type", t.gstRegistrationType, GST_REGISTRATION_TYPES),
    check("rsl_ck_stores_gstin_required", sql`${t.gstRegistrationType} = 'unregistered' or ${t.gstin} is not null`),
  ],
);

export const memberships = rsl.table(
  "rsl_memberships",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    role: enumText("role", ORG_ROLES).notNull(),
    allStores: boolean("all_stores").notNull().default(false),
    status: enumText("status", MEMBERSHIP_STATUSES).notNull().default("active"),
    ...stdColumns(),
  },
  (t) => [
    unique("rsl_uq_memberships_org_user").on(t.orgId, t.userId),
    index("rsl_idx_memberships_user_id").on(t.userId),
    enumCheck("rsl_ck_memberships_role", t.role, ORG_ROLES),
    enumCheck("rsl_ck_memberships_status", t.status, MEMBERSHIP_STATUSES),
    check("rsl_ck_memberships_cashier_stores", sql`${t.role} <> 'cashier' or ${t.allStores} = false`),
  ],
);

export const membershipStores = rsl.table(
  "rsl_membership_stores",
  {
    membershipId: uuid("membership_id")
      .notNull()
      .references(() => memberships.id, { onDelete: "cascade" }),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id),
  },
  (t) => [
    primaryKey({ name: "rsl_pk_membership_stores", columns: [t.membershipId, t.storeId] }),
    index("rsl_idx_membership_stores_store_id").on(t.storeId),
  ],
);
