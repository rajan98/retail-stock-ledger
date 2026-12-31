// Suppliers, customers, opening balances, the party ledger and settlements (spec 04 §5.3, §5.5).
import { sql } from "drizzle-orm";
import { bigint, boolean, check, index, integer, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import {
  bizDate,
  DOC_STATUSES,
  docColumns,
  entryVisibility,
  entryVisibilityCheck,
  enumCheck,
  enumText,
  id,
  money,
  stdColumns,
  ts,
  versionColumn,
} from "@/core/db/columns";
import { rsl } from "@/core/db/rsl-schema";
import { DOC_TYPES } from "@/core/documents/types";
import { organizations, stores } from "@/core/tenancy/schema";
import { CUSTOMER_TYPES, OPENING_DIRECTIONS, PARTY_TYPES, PAYMENT_STATUSES, SETTLEMENT_TARGET_TYPES } from "./types";

const orgId = () =>
  uuid("org_id")
    .notNull()
    .references(() => organizations.id);
const storeId = () =>
  uuid("store_id")
    .notNull()
    .references(() => stores.id);

export const suppliers = rsl.table(
  "rsl_suppliers",
  {
    id: id(),
    orgId: orgId(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    contactPerson: text("contact_person"),
    phone: text("phone"),
    altPhone: text("alt_phone"),
    email: text("email"),
    gstin: text("gstin"),
    pan: text("pan"),
    stateCode: text("state_code"),
    address: text("address"),
    paymentTermsDays: integer("payment_terms_days"),
    leadTimeDays: integer("lead_time_days"),
    notes: text("notes"),
    isActive: boolean("is_active").notNull().default(true),
    version: versionColumn(),
    ...stdColumns(),
  },
  (t) => [
    uniqueIndex("rsl_uq_suppliers_org_name").on(t.orgId, sql`lower(${t.name})`),
    uniqueIndex("rsl_uq_suppliers_org_code").on(t.orgId, t.code),
  ],
);

export const customers = rsl.table(
  "rsl_customers",
  {
    id: id(),
    orgId: orgId(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    phone: text("phone"),
    altPhone: text("alt_phone"),
    email: text("email"),
    customerType: enumText("customer_type", CUSTOMER_TYPES).notNull().default("retail"),
    gstin: text("gstin"),
    stateCode: text("state_code"),
    address: text("address"),
    creditEnabled: boolean("credit_enabled").notNull().default(false),
    /** Null is unlimited. */
    creditLimit: money("credit_limit"),
    isWalkIn: boolean("is_walk_in").notNull().default(false),
    notes: text("notes"),
    isActive: boolean("is_active").notNull().default(true),
    version: versionColumn(),
    ...stdColumns(),
  },
  (t) => [
    uniqueIndex("rsl_uq_customers_org_code").on(t.orgId, t.code),
    uniqueIndex("rsl_uq_customers_org_walk_in")
      .on(t.orgId)
      .where(sql`${t.isWalkIn}`),
    uniqueIndex("rsl_uq_customers_org_phone")
      .on(t.orgId, t.phone)
      .where(sql`${t.phone} is not null`),
    index("rsl_idx_customers_org_name").on(t.orgId, t.name),
    enumCheck("rsl_ck_customers_type", t.customerType, CUSTOMER_TYPES),
    check(
      "rsl_ck_customers_walk_in",
      sql`${t.isWalkIn} = (${t.customerType} = 'walk_in') and not (${t.isWalkIn} and (${t.creditEnabled} or not ${t.isActive}))`,
    ),
    check("rsl_ck_customers_credit_limit", sql`${t.creditLimit} is null or ${t.creditLimit} >= 0`),
  ],
);

export const openingBalances = rsl.table(
  "rsl_party_opening_balances",
  {
    id: id(),
    orgId: orgId(),
    storeId: storeId(),
    partyType: enumText("party_type", PARTY_TYPES).notNull(),
    partyId: uuid("party_id").notNull(),
    ...docColumns(),
    asOfDate: bizDate("as_of_date").notNull(),
    direction: enumText("direction", OPENING_DIRECTIONS).notNull(),
    amount: money("amount").notNull(),
    paidTotal: money("paid_total").notNull().default("0"),
    balanceDue: money("balance_due").notNull(),
    paymentStatus: enumText("payment_status", PAYMENT_STATUSES).notNull().default("unpaid"),
    notes: text("notes"),
    entryVisibility: entryVisibility(),
    version: versionColumn(),
    ...stdColumns(),
  },
  (t) => [
    uniqueIndex("rsl_uq_party_opening_balances_party")
      .on(t.storeId, t.partyType, t.partyId)
      .where(sql`${t.status} <> 'cancelled'`),
    index("rsl_idx_party_opening_balances_party").on(t.partyType, t.partyId),
    enumCheck("rsl_ck_party_opening_balances_status", t.status, DOC_STATUSES),
    enumCheck("rsl_ck_party_opening_balances_party_type", t.partyType, PARTY_TYPES),
    enumCheck("rsl_ck_party_opening_balances_payment_status", t.paymentStatus, PAYMENT_STATUSES),
    enumCheck("rsl_ck_party_opening_balances_direction", t.direction, OPENING_DIRECTIONS),
    check(
      "rsl_ck_party_opening_balances_side",
      sql`${t.direction} = 'advance' or (${t.direction} = 'payable') = (${t.partyType} = 'supplier')`,
    ),
    check("rsl_ck_party_opening_balances_amount", sql`${t.amount} > 0 and ${t.paidTotal} >= 0`),
    // Backstop for the settlement engine: never allocate more than the amount.
    check("rsl_ck_party_opening_balances_due", sql`${t.balanceDue} >= 0 and ${t.paidTotal} <= ${t.amount}`),
    entryVisibilityCheck("rsl_ck_party_opening_balances_entry_visibility", t.entryVisibility),
  ],
);

/** The source of truth for money owed. Append-only (trigger). */
export const partyLedgerEntries = rsl.table(
  "rsl_party_ledger_entries",
  {
    id: id(),
    seq: bigint("seq", { mode: "number" }).notNull().generatedAlwaysAsIdentity(),
    orgId: orgId(),
    storeId: storeId(),
    partyType: enumText("party_type", PARTY_TYPES).notNull(),
    partyId: uuid("party_id").notNull(),
    entryDate: bizDate("entry_date").notNull(),
    docType: enumText("doc_type", DOC_TYPES).notNull(),
    docId: uuid("doc_id").notNull(),
    debit: money("debit").notNull().default("0"),
    credit: money("credit").notNull().default("0"),
    narration: text("narration"),
    reversesEntryId: uuid("reverses_entry_id"),
    entryVisibility: entryVisibility(),
    createdBy: uuid("created_by"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("rsl_idx_party_ledger_entries_party_date").on(t.partyType, t.partyId, t.entryDate),
    index("rsl_idx_party_ledger_entries_store_party").on(t.storeId, t.partyType, t.partyId),
    index("rsl_idx_party_ledger_entries_doc").on(t.docType, t.docId),
    uniqueIndex("rsl_uq_party_ledger_entries_reverses").on(t.reversesEntryId),
    enumCheck("rsl_ck_party_ledger_entries_party_type", t.partyType, PARTY_TYPES),
    enumCheck("rsl_ck_party_ledger_entries_doc_type", t.docType, DOC_TYPES),
    check(
      "rsl_ck_party_ledger_entries_one_side",
      sql`${t.debit} >= 0 and ${t.credit} >= 0 and (${t.debit} > 0) <> (${t.credit} > 0)`,
    ),
    entryVisibilityCheck("rsl_ck_party_ledger_entries_entry_visibility", t.entryVisibility),
  ],
);

/** Allocation of a payment or credit (source) to a bill, sale or opening balance (target). Voided, never deleted. */
export const settlements = rsl.table(
  "rsl_settlements",
  {
    id: id(),
    orgId: orgId(),
    storeId: storeId(),
    partyType: enumText("party_type", PARTY_TYPES).notNull(),
    partyId: uuid("party_id").notNull(),
    sourceDocType: enumText("source_doc_type", DOC_TYPES).notNull(),
    sourceDocId: uuid("source_doc_id").notNull(),
    targetDocType: enumText("target_doc_type", SETTLEMENT_TARGET_TYPES).notNull(),
    targetDocId: uuid("target_doc_id").notNull(),
    amount: money("amount").notNull(),
    settledDate: bizDate("settled_date").notNull(),
    entryVisibility: entryVisibility(),
    voidedAt: ts("voided_at"),
    voidedBy: uuid("voided_by"),
    createdBy: uuid("created_by"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("rsl_idx_settlements_target").on(t.targetDocType, t.targetDocId),
    index("rsl_idx_settlements_source").on(t.sourceDocType, t.sourceDocId),
    index("rsl_idx_settlements_party").on(t.storeId, t.partyType, t.partyId),
    enumCheck("rsl_ck_settlements_party_type", t.partyType, PARTY_TYPES),
    enumCheck("rsl_ck_settlements_source_doc_type", t.sourceDocType, DOC_TYPES),
    enumCheck("rsl_ck_settlements_target_doc_type", t.targetDocType, SETTLEMENT_TARGET_TYPES),
    check("rsl_ck_settlements_amount", sql`${t.amount} > 0`),
    entryVisibilityCheck("rsl_ck_settlements_entry_visibility", t.entryVisibility),
  ],
);
