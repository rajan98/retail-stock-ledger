# 04: Database

## 1. Physical layout and isolation

- **Host:** the existing Supabase project, database `postgres`, which already contains the e-commerce project's tables (in `public`).
  Local development and production share it for now ([ADR-0015](../adr/0015-vercel-first-hosting.md)).
- **Isolation:** every RSL object lives in a dedicated Postgres **schema `rsl`**, and every object name also starts with
  `rsl_` ([ADR-0003](../adr/0003-schema-rsl-and-prefix.md)). In Postgres a *schema* is the namespace that separates
  tables inside one database. It gives the same separation the user wanted from "a separate DB", and it works with
  Supabase's connection pooler (which only targets `postgres`).
- **Roles:**

| Role | Purpose | Privileges |
|---|---|---|
| `rsl_migrator` | Owns schema `rsl`, runs migrations (DDL) | Owner of `rsl` and everything in it. No rights on other schemas |
| `rsl_app` | Runtime role used by the app | `USAGE` on `rsl`. `SELECT, INSERT, UPDATE, DELETE` on tables. `USAGE, SELECT` on sequences. `EXECUTE` on functions. **No DDL. No access to `public`/e-commerce tables** |

- Schema `rsl` must **not** be added to Supabase "Exposed schemas" (Data API). The app talks to Postgres directly, so
  PostgREST, `anon` and `authenticated` never see RSL tables.
- Connection usernames through Supabase's pooler are `rsl_app.<project_ref>` / `rsl_migrator.<project_ref>`.

### 1.1 Bootstrap SQL (one-time, run by the DB owner)

[`db/bootstrap/00_rsl_bootstrap.sql`](../../db/bootstrap/00_rsl_bootstrap.sql) is the source of truth; the block below
summarizes it. Replace the `<<…>>` placeholders at run time and never commit real passwords.
`db/bootstrap/dev_isolation_fixture.sql` is only for CI and Docker databases. **Never run it on the shared project.**

```sql
-- Run as the database owner (Supabase: role "postgres") in the SQL editor or psql.
create role rsl_migrator login password '<<MIGRATOR_PASSWORD>>' noinherit;
create role rsl_app      login password '<<APP_PASSWORD>>'      noinherit;
grant rsl_migrator to postgres;                       -- lets the owner create the schema for rsl_migrator

create schema if not exists rsl authorization rsl_migrator;
revoke all on schema rsl from public;
grant usage on schema rsl to rsl_app;

alter default privileges for role rsl_migrator in schema rsl
  grant select, insert, update, delete on tables to rsl_app;
alter default privileges for role rsl_migrator in schema rsl
  grant usage, select on sequences to rsl_app;
alter default privileges for role rsl_migrator in schema rsl
  grant execute on functions to rsl_app;

create schema if not exists extensions;                          -- exists on Supabase, not on plain Postgres
grant usage on schema extensions to rsl_migrator, rsl_app;
create extension if not exists pg_trgm with schema extensions;   -- fuzzy item search (DB-wide, harmless)

alter role rsl_migrator set search_path = rsl, extensions, public;
alter role rsl_app      set search_path = rsl, extensions, public;
alter role rsl_app      set statement_timeout = '15s';
alter role rsl_app      set idle_in_transaction_session_timeout = '30s';

-- Older projects let every role create in schema public; Postgres 15+ does not. Only with the owner's agreement
-- (the database owner "postgres" keeps its rights):
--   revoke create on schema public from public;
```

Verification queries (run as `rsl_app`, expected result in comments):
```sql
select current_user;                                        -- rsl_app
select count(*) from information_schema.tables
 where table_schema = 'public';                             -- e-commerce tables may be listed, but:
select * from public.<any_ecommerce_table> limit 1;         -- ERROR: permission denied
create table rsl.rsl_tmp(x int);                            -- ERROR: permission denied (no DDL)
```

## 2. Naming conventions

| Object | Pattern | Example |
|---|---|---|
| Schema | `rsl` | `rsl` |
| Table | `rsl_<plural_snake>` | `rsl_purchase_bill_lines` |
| Column | `snake_case`. FKs `<entity>_id` | `supplier_id` |
| Primary key | `id` (uuid v7) | |
| Index | `rsl_idx_<table_without_rsl>_<cols>` | `rsl_idx_sales_store_date` |
| Unique | `rsl_uq_<table_without_rsl>_<cols>` | `rsl_uq_items_org_sku` |
| Check | `rsl_ck_<table_without_rsl>_<rule>` | `rsl_ck_stock_movements_one_side` |
| Foreign key | Drizzle default (`<table>_<col>_<ref>_fk`, which already starts with `rsl_`) | |
| Function | `rsl_fn_<purpose>` | `rsl_fn_set_updated_at` |
| Trigger | `rsl_trg_<table_without_rsl>_<purpose>` | `rsl_trg_items_set_updated_at` |
| Migration journal table | `rsl.rsl_drizzle_migrations` | |

Keep names ≤ 63 characters (the Postgres limit). Abbreviate the table part if needed.
**No hyphens** in identifiers (they would force double quotes in every query).

## 3. Data types

| Kind | SQL type | Drizzle helper (`core/db/columns.ts`) | Notes |
|---|---|---|---|
| Id | `uuid` | `id()` | UUID v7 generated in app (`newId()`) |
| Money amount | `numeric(14,2)` | `money()` | Up to ₹999,999,999,999.99 |
| Rate / unit cost / price | `numeric(18,6)` | `rate()` | Supplier rates have up to 6 decimals |
| Quantity | `numeric(14,3)` | `qty()` | Loose kg/L sales |
| Percent / GST rate | `numeric(5,2)` | `pct()` | |
| Conversion factor | `numeric(14,6)` | `factor()` | |
| Business date | `date` | `bizDate()` | In store timezone |
| Timestamp | `timestamptz` | `ts()` | UTC |
| Enumerations | `text` + `CHECK (col in (...))` | `enumText(values)` | Values from `types.ts` `as const` arrays. No PG enums ([ADR-0004](../adr/0004-logic-in-code-minimal-triggers.md)) |
| Flexible JSON | `jsonb` | | Only for audit snapshots, import errors and setting values |

Drizzle returns `numeric` as **string**. Convert with `D()` from `core/money` and never with `Number()`.

## 4. Standard columns

**Entry visibility:** [Spec 11 §5](11-restricted-access-and-store-profiles.md#5-persistence-and-code-map)
defines the exact `entry_visibility` column, tables, propagation and indexes. Include it when each table first ships
(helpers `entryVisibility()`, `entryVisibilityCheck()`).

- `id uuid primary key`
- `org_id uuid not null references rsl_organizations` on every org-owned table
- `store_id uuid not null references rsl_stores` on every store-owned table (documents, balances…)
- `created_at timestamptz not null default now()`, `updated_at timestamptz not null default now()` (trigger-maintained)
- `created_by uuid null references rsl_users`, `updated_by uuid null references rsl_users`
- Masters: `is_active boolean not null default true` (no hard deletes once referenced)
- Documents: `status text not null` (`draft|posted|cancelled`), `posted_at`, `posted_by`, `cancelled_at`, `cancelled_by`, `cancel_reason`, `doc_number text null` (set on post)
- Editable rows (masters, drafts): `version int not null default 1` for optimistic locking (`WHERE version = $expected`)

**Forward and cross-layer references:** some columns point at a table the declaring schema may not import (a later phase,
or a `core` table pointing at a module table). Declare a plain `uuid` column in Drizzle and add the foreign key with a
custom SQL migration once both tables exist. Known cases: `supplier_id` in `rsl_item_aliases` and
`rsl_item_price_history` (FK added in P04); `logo_media_id`, `image_media_id`, `attachment_media_id` (FK added in P09);
`core` tables' `org_id`/`store_id` (FK added in the phase that creates the table).

## 5. Table catalog

Legend: **PK** primary key · **FK** foreign key · **U** unique · `std` = standard audit columns (§4) ·
`doc` = standard document columns (§4). Types use the §3 names.

### 5.1 Identity, tenancy, platform (module `tenancy`, `core/auth`, `core/audit`)

P01 also owns `rsl_owner_pins` and `rsl_ledger_unlocks` per [Spec 11 §5](11-restricted-access-and-store-profiles.md#5-persistence-and-code-map).
Store profiles use `rsl_settings`, not separate catalogs.

Table definitions: `rsl_users`, `rsl_auth_*`, `rsl_owner_pins`, `rsl_ledger_unlocks` in `src/core/auth/schema.ts`;
organizations, stores, memberships in `src/core/tenancy/schema.ts`; `src/core/{entitlements,settings,audit}/schema.ts`
for the rest. `created_by`/`updated_by` (and the org/store keys of PIN and unlock rows) get foreign keys in migration `0003`.

| Table | Key columns | Notes |
|---|---|---|
| `rsl_users` | id, name, email (U, CK lowercase), email_verified bool, image, platform_role (`super_admin`\|null), status (`active`\|`disabled`), last_login_at, std | Better Auth "user" model (camelCase TS keys mapped to snake_case columns) |
| `rsl_auth_sessions` | id, user_id FK (cascade), token (U), expires_at, ip_address, user_agent, created_at, updated_at | Better Auth "session" |
| `rsl_auth_accounts` | id, user_id FK (cascade), account_id, provider_id, password (scrypt hash), access_token, refresh_token, id_token, access_token_expires_at, refresh_token_expires_at, scope, created_at, updated_at · U(provider_id,account_id) | Better Auth "account" |
| `rsl_auth_verifications` | id, identifier, value, expires_at, created_at, updated_at | Better Auth "verification" (unused while there is no email) |
| `rsl_auth_rate_limits` | id, key (U), count int, last_request bigint (ms, start of the window) | Fixed-window counters for `consumeRateLimit` (sign-in, password change, PIN) and Better Auth's HTTP limiter. No `updated_at` |
| `rsl_owner_pins` | id, org_id FK, user_id FK, pin_hash, updated_at · U(org_id,user_id) | PIN throttling uses `rsl_auth_rate_limits` |
| `rsl_ledger_unlocks` | id, org_id FK, user_id FK, session_id FK (cascade), store_id FK null (overview), purpose (`views`\|`complete_export`\|`day_reconciliation`), view (`internal`\|`consolidated`, default `internal`), created_at, expires_at, revoked_at | 10-minute grant ([Spec 11 §2](11-restricted-access-and-store-profiles.md#2-enforcement-and-lifecycle)) |
| `rsl_organizations` | id, name, slug (U), legal_name, gstin, phone, email, address, status (`trial`\|`active`\|`suspended`), trial_ends_at, notes, std | Tenant root. `notes` are platform-only |
| `rsl_org_entitlements` | id, org_id FK, key, bool_value, int_value, updated_by, updated_at · U(org_id,key) | Keys defined in `core/entitlements/registry.ts` |
| `rsl_stores` | id, org_id FK, code (URL-safe), name, legal_name, gstin, gst_registration_type (`regular`\|`composition`\|`unregistered`), state_code, address_line1/2, city, pincode, phone, email, timezone (default `Asia/Kolkata`), doc_prefix, invoice_footer, bank_details, upi_id, logo_media_id, is_active, std · U(org_id,code) · U(org_id,doc_prefix) · CK gstin required unless `unregistered` | |
| `rsl_memberships` | id, org_id FK, user_id FK, role (`owner`\|`admin`\|`manager`\|`cashier`\|`viewer`), all_stores bool, status (`active`\|`disabled`), std · U(org_id,user_id) · CK `role <> 'cashier' or all_stores = false` | |
| `rsl_membership_stores` | membership_id FK (cascade), store_id FK · PK(both) | Used when `all_stores=false` |
| `rsl_settings` | id, org_id FK, store_id FK null, key, value jsonb, updated_by, updated_at · U NULLS NOT DISTINCT(org_id, store_id, key) | Keys/types in `core/settings/registry.ts` |
| `rsl_audit_logs` | id, org_id null, store_id null, actor_user_id null, action, entity_type, entity_id, summary, before jsonb, after jsonb, request_id, ip, user_agent, entry_visibility (`authorized`\|`internal`), created_at · index (org_id,created_at), (entity_type,entity_id) | **Append-only.** No foreign keys, so history survives |

### 5.2 Catalog (module `catalog`), org-level

| Table | Key columns | Notes |
|---|---|---|
| `rsl_units` | id, org_id null (null = system unit), code (`PCS`,`BAG`,`KG`,`GM`,`LTR`,`ML`,`BOX`,`MTR`,`SET`,`PAIR`,`ROLL`), name, allows_decimal bool, is_active, std · U(org_id,code) nulls not distinct | System units seeded by `pnpm db:seed` |
| `rsl_brands` | id, org_id, name, std, is_active · U(org_id, lower(name)) | |
| `rsl_categories` | id, org_id, parent_id null, name, sort_order, default_gst_rate pct null, std, is_active · U(org_id,parent_id,lower(name)) | 2 levels recommended (Paint › Primer). `default_gst_rate` suggests the GST of new items |
| `rsl_item_groups` | id, org_id, name, brand_id null, category_id null, std, is_active · U(org_id, lower(name)) | Product family |
| `rsl_items` | id, org_id, sku (U per org, auto `ITM-000123` if blank), name (display), brand_id, category_id, item_group_id, shade, pack_size qty, pack_unit_id, base_unit_id, hsn_code, gst_rate pct, mrp money null, track_stock bool default true, base_unit_locked bool default false (set on first stock movement), description, image_media_id null, barcode null (future), is_active, search_text, version, std | `search_text` = normalized name, shade and brand (`itemSearchText`), GIN trigram index |
| `rsl_item_aliases` | id, org_id, item_id FK, supplier_id null, alias, alias_normalized, source (`manual`\|`purchase`\|`import`), created_by, created_at · U(org_id, supplier_id, alias_normalized) nulls not distinct | Supplier-specific or global. GIN trigram on `alias_normalized` |
| `rsl_item_unit_conversions` | id, item_id FK, unit_id FK, factor_to_base factor, is_purchase_default, is_sale_default · U(item_id,unit_id) | e.g., BOX = 12 PCS |
| `rsl_store_items` | id, org_id, store_id, item_id, selling_price rate null, price_includes_tax bool, min_selling_price rate null, reorder_level qty null, reorder_qty qty null, rack_location, is_listed bool default true, version, std · U(store_id,item_id) | Per-store pricing and stock settings. New rows take the store setting `sales.default_price_includes_tax` |
| `rsl_item_price_history` | id, org_id, store_id null, item_id, price_type (`mrp`\|`selling`\|`purchase`), old_value rate null, new_value rate, effective_date, source_doc_type, source_doc_id, supplier_id null, source (`manual`\|`purchase_post`\|`legacy_import`), changed_by, entry_visibility, created_at | **Append-only** (trigger). Read with `scopeEntryVisibility` |

### 5.3 Core ledgers (modules `inventory`, `parties`, `core/numbering`, `core/period-lock`)

| Table | Key columns | Notes |
|---|---|---|
| `rsl_document_sequences` | id, org_id, store_id, doc_type, fiscal_year (`2026-27`), prefix, next_value int, pad_length, updated_at · U(store_id,doc_type,fiscal_year) | Row-locked when numbering |
| `rsl_stock_movements` | id, seq (identity, insert order), org_id, store_id, item_id, movement_type (`opening`\|`purchase`\|`purchase_return`\|`sale`\|`sale_return`\|`adjustment_in`\|`adjustment_out`\|`count_in`\|`count_out`\|`transfer_in`\|`transfer_out`), qty_in qty, qty_out qty, unit_cost rate, value money, balance_qty_after qty, avg_cost_after rate, business_date, doc_type, doc_id, doc_line_id, reverses_movement_id null (U), entry_visibility, created_by, created_at · CK exactly one of qty_in/qty_out > 0 | **Append-only.** Index (store_id,item_id,seq), (doc_type,doc_id) |
| `rsl_stock_balances` | store_id, item_id (PK both), org_id, qty_on_hand qty, avg_cost rate, stock_value money, last_purchase_rate rate, last_purchase_date, last_sale_date, last_movement_at, updated_at | Cache maintained by `recordStockMovements()` |
| `rsl_party_ledger_entries` | id, seq (identity), org_id, store_id, party_type (`supplier`\|`customer`), party_id, entry_date, doc_type, doc_id, debit money, credit money, narration, reverses_entry_id null (U), entry_visibility, created_by, created_at · CK one side > 0 | **Append-only.** Index (party_type,party_id,entry_date), (store_id,party_type,party_id), (doc_type,doc_id) |
| `rsl_settlements` | id, org_id, store_id, party_type, party_id, source_doc_type, source_doc_id, target_doc_type (`purchase_bill`\|`sale`\|`opening_balance`), target_doc_id, amount money, settled_date, entry_visibility, voided_at null, voided_by, created_by, created_at | Allocation of payments/credits to bills, sales and opening balances; voided, never deleted |
| `rsl_day_closings` | id, org_id, store_id, business_date (U per store), status (`open`\|`closed`), opening_cash, cash_sales, cash_receipts, cash_refunds, cash_supplier_payments, cash_expenses, expected_cash, counted_cash, variance, upi_total, card_total, bank_total, cheque_total, credit_sales_total, bill_count, notes, closed_by, closed_at, reopened_by, reopened_at, reopen_reason, std | Table created in Phase 03 (lock check). Workflow in Phase 07 |

### 5.4 Inventory operations (module `inventory`)

| Table | Key columns |
|---|---|
| `rsl_stock_adjustments` | id, org_id, store_id, doc, adjustment_date, reason (`damage`\|`expired`\|`theft_loss`\|`internal_use`\|`sample`\|`found`\|`correction`\|`opening`), notes, entry_visibility, version, std · U(store_id,doc_number) |
| `rsl_stock_adjustment_lines` | id, adjustment_id FK (cascade), line_no, item_id, direction (`in`\|`out`), qty, unit_id, conversion_factor, base_qty, unit_cost rate null (per base unit; required for `in` when there is no avg), notes |
| `rsl_stock_counts` | id, org_id, store_id, doc, count_date, scope (`all`\|`category`\|`brand`\|`custom`), scope_ref, notes, entry_visibility, version, std · U(store_id,doc_number) |
| `rsl_stock_count_lines` | id, count_id FK (cascade), item_id, system_qty qty (snapshot at start), counted_qty qty null, expected_qty qty null (on hand when entered), difference_qty qty, unit_cost rate, counted_by, counted_at · U(count_id,item_id) |

### 5.5 Parties (module `parties`), org-level

| Table | Key columns |
|---|---|
| `rsl_suppliers` | id, org_id, code (U per org, `SUP-0001`), name, contact_person, phone, alt_phone, email, gstin, pan, state_code, address, payment_terms_days int, lead_time_days int, notes, is_active, version, std · U(org_id, lower(name)) |
| `rsl_customers` | id, org_id, code (U per org, `CUS-0001`), name, phone (U per org when not null), alt_phone, email, customer_type (`walk_in`\|`retail`\|`contractor`\|`painter`\|`business`), gstin, state_code, address, credit_enabled bool, credit_limit money null, is_walk_in bool (at most one per org), notes, is_active, version, std · CK walk-in is active and never on credit |
| `rsl_party_opening_balances` | id, org_id, store_id, party_type, party_id, doc, as_of_date, direction (`payable`\|`receivable`\|`advance`), amount money, paid_total (cache), balance_due (cache), payment_status, notes, entry_visibility, version, std · U(store_id, party_type, party_id) where status <> 'cancelled' · CK balance_due >= 0, paid_total <= amount |

### 5.6 Purchasing (module `purchasing`), store-level

| Table | Key columns |
|---|---|
| `rsl_purchase_bills` | id, org_id, store_id, supplier_id, doc, supplier_bill_number, supplier_bill_date, received_date, due_date, tax_mode (`intra`\|`inter`), prices_include_tax bool, subtotal money, line_discount_total, bill_discount money, other_charges money, other_charges_gst_rate pct null, taxable_total, cgst_total, sgst_total, igst_total, round_off money, grand_total, paid_total (cache), balance_due (cache), payment_status (`unpaid`\|`partial`\|`paid`), source (`manual`\|`import`), attachment_media_id null, notes, version, std · U(store_id, supplier_id, supplier_bill_number) where status <> 'cancelled' |
| `rsl_purchase_bill_lines` | id, bill_id FK, line_no, item_id, description_snapshot, hsn_snapshot, qty, free_qty qty default 0, unit_id, conversion_factor, base_qty, rate, discount_pct, discount_amount, taxable_amount, gst_rate, cgst_amount, sgst_amount, igst_amount, line_total, mrp money null, landed_unit_cost rate (per base unit, set on post) |
| `rsl_purchase_returns` | id, org_id, store_id, supplier_id, purchase_bill_id null, doc, return_date, reason, tax_mode, totals (as bill), notes, std |
| `rsl_purchase_return_lines` | id, return_id FK, line_no, item_id, purchase_bill_line_id null, qty, unit_id, conversion_factor, base_qty, rate, taxable_amount, gst_rate, cgst/sgst/igst amounts, line_total, unit_cost rate |
| `rsl_supplier_payments` | id, org_id, store_id, supplier_id, doc, payment_date, amount money, mode (`cash`\|`upi`\|`bank_transfer`\|`cheque`\|`card`\|`other`), reference_no, cheque_number, cheque_date, cheque_status (`pending`\|`cleared`\|`bounced`) null, bank_name, notes, std |
| `rsl_supplier_credit_notes` | id, org_id, store_id, supplier_id, doc, note_date, supplier_note_number, reason_type (`scheme`\|`rate_difference`\|`cash_discount`\|`damage`\|`other`), amount money, purchase_bill_id null, notes, std |
| `rsl_supplier_deposits` | id, org_id, store_id, supplier_id, doc, deposit_date, purpose, amount, mode, reference_no, refunded_amount money default 0, refunded_date, notes, std |

### 5.7 Sales (module `sales`), store-level

| Table | Key columns |
|---|---|
| `rsl_sales` | id, org_id, store_id, doc, sale_type (`invoice`\|`daily_summary`), sale_date, sold_at ts, customer_id (walk-in by default), customer_name_snapshot, customer_phone_snapshot, customer_gstin_snapshot, customer_address_snapshot, place_of_supply_state, tax_mode, invoice_kind (`tax_invoice`\|`bill_of_supply`), subtotal, line_discount_total, bill_discount, taxable_total, cgst_total, sgst_total, igst_total, round_off, grand_total, paid_total, balance_due, payment_status, cogs_total, gross_profit, salesperson_user_id, notes, version, std |
| `rsl_sale_lines` | id, sale_id FK, line_no, item_id, description_snapshot, hsn_snapshot, qty, unit_id, conversion_factor, base_qty, unit_price rate, price_includes_tax bool, mrp_snapshot, discount_pct, discount_amount, taxable_amount, gst_rate, cgst/sgst/igst amounts, line_total, unit_cost_snapshot rate (per base unit, set on post), cogs_amount money, profit_amount money |
| `rsl_sale_payments` | id, sale_id FK, mode (`cash`\|`upi`\|`card`\|`bank_transfer`\|`cheque`\|`credit`), amount money, reference_no, created_at · `credit` = amount left due (named customers only) |
| `rsl_sale_returns` | id, org_id, store_id, sale_id null, customer_id, doc, return_date, reason, refund_mode (`cash`\|`upi`\|`bank_transfer`\|`adjust_due`\|`store_credit`), refund_amount, totals (as sale), notes, std |
| `rsl_sale_return_lines` | id, return_id FK, line_no, item_id, sale_line_id null, qty, unit_id, conversion_factor, base_qty, unit_price, taxable_amount, gst_rate, tax amounts, line_total, unit_cost rate, restock bool default true |
| `rsl_customer_receipts` | id, org_id, store_id, customer_id, doc, receipt_date, amount, mode, reference_no, notes, std |
| `rsl_invoice_share_links` | id, sale_id FK, token_hash (U), expires_at, revoked_at, created_by, created_at, last_viewed_at, view_count |

### 5.8 Cash (module `cash`)

| Table | Key columns |
|---|---|
| `rsl_expense_categories` | id, org_id, name, is_system bool, is_active, std · U(org_id, lower(name)) |
| `rsl_expenses` | id, org_id, store_id, doc, expense_date, category_id, amount, mode, paid_to, reference_no, notes, attachment_media_id null, std |

### 5.9 Media and import (modules `media`, `data-import`)

| Table | Key columns |
|---|---|
| `rsl_media_files` | id, org_id, store_id null, provider, bucket, object_key (U), content_type, size_bytes bigint, checksum_sha256, purpose (`item_image`\|`bill_attachment`\|`expense_receipt`\|`store_logo`), entity_type, entity_id, status (`pending`\|`ready`\|`deleted`), uploaded_by, created_at, deleted_at |
| `rsl_import_jobs` | id, org_id, store_id null, import_type (`items`\|`suppliers`\|`customers`\|`opening_stock`\|`opening_balances`\|`price_history`), status (`validating`\|`ready`\|`committing`\|`completed`\|`failed`\|`cancelled`), file_name, total_rows, success_rows, error_rows, errors jsonb, summary jsonb, created_by, created_at, completed_at |

## 6. Approved DB functions and triggers (the complete list)

Everything else is done in TypeScript. Adding to this list requires an ADR ([ADR-0004](../adr/0004-logic-in-code-minimal-triggers.md)).

| Function | Trigger(s) | Purpose |
|---|---|---|
| `rsl.rsl_fn_set_updated_at()` | `rsl_trg_<table>_set_updated_at` BEFORE UPDATE on every table with `updated_at` | Keeps `updated_at` correct for any write path |
| `rsl.rsl_fn_forbid_update_delete()` | `rsl_trg_<table>_append_only` BEFORE UPDATE OR DELETE on `rsl_stock_movements`, `rsl_party_ledger_entries`, `rsl_audit_logs`, `rsl_item_price_history` | Guarantees ledgers are append-only. It raises an exception |

```sql
create or replace function rsl.rsl_fn_set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

create or replace function rsl.rsl_fn_forbid_update_delete() returns trigger language plpgsql as $$
begin raise exception 'RSL: % on % is not allowed (append-only ledger)', tg_op, tg_table_name; end $$;
```

`TRUNCATE` is not blocked, so test cleanup can use it. Production roles never run TRUNCATE.

## 7. Indexing guidelines

- Every FK column used in joins gets an index.
- Store-scoped documents: `(store_id, <date_col> desc)` and `(store_id, status)`. Doc numbers: U `(store_id, doc_number)`.
- Items: GIN trigram on `rsl_items.search_text` and `rsl_item_aliases.alias_normalized`. B-tree on `(org_id, sku)`.
- Ledgers: `(store_id, item_id, created_at)` and `(party_type, party_id, entry_date)`.
- Partial indexes for open items: e.g. `rsl_purchase_bills (supplier_id) where payment_status <> 'paid' and status = 'posted'`.
- Re-check with `EXPLAIN ANALYZE` for every report query in Phase 08.

## 8. Migrations

- Tool: **drizzle-kit**. Config (`drizzle.config.ts`): `schemaFilter: ['rsl']`, `tablesFilter: ['rsl_*']`,
  `migrations: { schema: 'rsl', table: 'rsl_drizzle_migrations' }`, `out: 'db/migrations'`, credentials from `DIRECT_DATABASE_URL`.
- **Never** use `drizzle-kit push` against a shared or remote DB (local throwaway DB only).
- `pnpm db:migrate` runs our own runner (`scripts/lib/migrate.ts`), not `drizzle-kit migrate`: drizzle's migrator always
  runs `CREATE SCHEMA`, which needs database-wide `CREATE` that `rsl_migrator` deliberately lacks. It keeps drizzle's
  journal format and revokes journal writes from `rsl_app`.
- Never write `CREATE SCHEMA` in a migration; `0001_rsl_schema_baseline.sql` is a no-op for that reason.
- Table changes: edit the module's `schema.ts` → `pnpm db:generate` → review SQL → commit SQL + snapshot.
- Approved functions and triggers: `pnpm db:generate:custom --name=<name>` → write SQL by hand (idempotent `create or replace`).
- Migrations are forward-only. A mistake is fixed with a new migration.
- Destructive changes (drop or rename a column) need a two-step migration across releases plus a change record.
- Full procedure: [rsl-db-migration skill](../../.github/skills/rsl-db-migration/SKILL.md).

| Migration | Content |
|---|---|
| `0000_rsl_core_functions` | `rsl_fn_set_updated_at`, `rsl_fn_forbid_update_delete` |
| `0001_rsl_schema_baseline` | No-op |
| `0002_rsl_identity_tenancy` | P01 identity, tenancy, entitlement, setting, audit, PIN, unlock and rate-limit tables |
| `0003_rsl_identity_tenancy_triggers` | `updated_at` triggers, audit append-only trigger, late foreign keys (custom SQL) |
| `0004_rsl_store_doc_prefix_unique` | U(org_id, doc_prefix) on `rsl_stores` |
| `0005_rsl_ledger_unlock_view` | `rsl_ledger_unlocks.view` |
| `0006_rsl_owner_pins_drop_unused` | Drops three never-used counter columns of `rsl_owner_pins` |

## 9. Seeds

- `db/seeds/system.ts` (idempotent, every environment): system units only. Per-org defaults (walk-in customer, expense
  categories) are created lazily by their modules on first use. Settings defaults live in code (not seeded).
- `db/seeds/demo.ts` (local/staging only): a demo org with 2 stores, users per role, ~200 items across paint,
  adhesives and putty, suppliers, and sample bills and sales. It is generated synthetically and contains **no real client data**.
  Never run it on a database that holds real data.

## 10. Backups and restore

- Supabase daily backups (per plan) cover the whole DB.
- Additionally, a weekly logical backup of **only RSL**: `pg_dump --schema=rsl --no-owner --no-privileges -Fc`,
  stored in object storage (procedure in [10-deployment-and-environments.md](10-deployment-and-environments.md) §7).
- Restore drill once per quarter into a scratch database (documented in a change record).
