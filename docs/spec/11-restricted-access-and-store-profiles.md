# 11: Restricted entry access and store profiles

**Implemented in P01** (policy, PIN, grants, store profiles); document columns arrive with their phases ·
[ADR-0012](../adr/0012-restricted-entry-visibility.md) · Extends [tenant access](05-auth-tenancy-rbac.md) and [security](09-security.md).

## 1. One ledger, three views

Every transaction is real. Visibility controls disclosure, not posting, document numbering, tax, valuation or retention. There are no dummy entries, duplicate books or parallel FY sequences.

| View | Rows within the authorized tenant, stores and normal permissions |
|---|---|
| Authorized (default, including locked owners) | `authorized` only. All non-owners, including org admins, stay here. |
| Internal | `internal` only. Requires an active org `owner` and personal PIN unlock. |
| Consolidated | Both classes exactly once. Same unlock. Read-only reporting view. |

Reuse `/app/[orgSlug]/[storeCode]` and `/app/[orgSlug]/overview`, their KPI cards, filters and drill-downs. **All stores** selects geography, not visibility. An owner-only **Unlock restricted views** action opens a PIN dialog; after verification show a labelled view selector, expiry and **Lock now**. Never unlock by URL, shortcut alone or persisted browser preference.

## 2. Enforcement and lifecycle

1. Only platform `super_admin` sets `ledger.internal` in `/platform/orgs/[orgId]` → Entitlements (`rsl_org_entitlements.bool_value`, missing = `false`). Audit changes. Platform access alone never grants tenant reads.
2. Enrol, replace or reset only one's own PIN after fresh account reauthentication through `AuthProvider`. Replacing a PIN also needs the current PIN; only the platform super admin can clear a forgotten PIN (audited, [ADR-0013](../adr/0013-admin-provisioned-accounts.md)). The PIN has 6 digits and no single repeated digit or straight run (`123456`, `987654`). Use a separate salted scrypt hash via the adapter. Limit verification across server instances to five attempts per owner/org per 15 minutes with atomic DB counters. Use generic failures. Audit setup, reset, failed/successful unlock and revocation via `recordAudit`; never log PINs, hashes or session tokens.
3. Grant at most 10 minutes, non-sliding, bound to the authenticated session, user, org and exact store or authorized overview scope. A browser session holds **one grant**: a new unlock revokes the earlier one. Revoke on lock, logout, scope switch (switching store or leaving the overview locks), PIN/password change, membership/access change or entitlement change. Clear sensitive client state on lock/expiry; revalidate on navigation and tab restore. No shared caching or offline persistence.
4. `getRequestContext`, `defineAction` and `defineRoute` resolve live membership, store access, permissions, entitlement and grant server-side on every read/write, including downloads. Intersect `scopeOrg`/`scopeStore` with visibility **before** joins, aggregation, counts and pagination. Reject invalid elevated requests; return not-found for inaccessible IDs. Never trust a client class, role or grant. Recheck under transaction lock before posting.
5. When off, deny new internal documents, posting internal drafts and interactive elevated views. Revoke grants immediately; re-enabling requires fresh unlock. Never relabel, delete, expose or omit history. Where internal history exists, retain owner PIN-gated **complete records export** and **day reconciliation** as separate purpose-limited actions with normal permissions, independent of this toggle. Reconciliation allows close/reopen with full cash totals but no document drill-down. Internal document corrections require re-enabling. Ordinary orgs without restricted history keep existing reporting access.

## 3. Posting and downstream isolation

- New documents take the server-validated entry view. Imports default to authorized; reject visibility columns. Lines, tenders, ledger effects, returns, refunds, allocations, cancellations, reversals and amendment drafts inherit the source class atomically. No reclassification. Reject mixed-class links; restrict FIFO allocations to matching targets. Keep walk-in no-credit, named customer limits across **all** dues, GST and period locks unchanged. Return generic validation failures without hidden amounts.
- Apply the same scope to search, suggestions, statements, aging, balances, activity, audit payloads, notifications, print/PDF, exports and attachments. Derive subtotals from scoped rows, never global cached totals. Protect purchase price history and supplier aliases; do not publish internal supplier text to shared search. No public share links for internal invoices. Stream restricted files through an authorized handler, not reusable public URLs.
- **Physical stock:** one `rsl_stock_balances` per store/item. All movements feed availability, negative-stock checks, WAC, COGS and physical counts. Show permitted real on-hand quantities for operations, not hidden movement details. Suppress blended cost/profit and reconciliation breakdowns in partial views when they reveal restricted activity. Never post count differences against filtered stock.
- **Cash:** one `rsl_day_closings` row per store/date. `getDayCashSummary` reconciles all movements and carries forward actual counted cash. On mixed or restricted days staff with `day.close` can submit a blind count into the open row. Only an unlocked owner sees full expected cash and variance and can finalize/reopen through the dedicated reconciliation action with normal permissions. Serialize closing with posting and recheck for internal entries before close. The lock applies to both classes. Never close against a subtotal.
- Label partial dashboards and exports by scope; never offer partial figures as complete accounts, GST filing helpers or full audit. Complete outputs include both classes under normal status, reversal, FY and GST rules. Require unlocked Consolidated plus existing permissions where restricted records contribute, subject to §2.5. Audit complete exports. Never silently narrow a complete request.

## 4. Store profiles

Owner/admin with `org.settings.manage` edits a store's profile in Settings → Preferences (store level). Use `rsl_settings.value` (JSONB, non-null store scope), `getSetting`/`setSetting` and audited Zod-validated keys:

| Key | Values and effect |
|---|---|
| `store.profile` | `general` (default): standard layout; `hardware`: emphasize units and pack conversions; `paint`: shade and pack size; `electronics`: SKU and brand; `custom`: general baseline with explicit overrides. |
| `store.profile_overrides` | Default `{}`. Shape `{ columns?, fieldLabels?, dashboardCards? }`: show/hide optional catalog columns, rename their labels, order dashboard cards. Explicit store overrides win over preset, then general defaults. |

Resolve on store switch. Changing preset preserves explicit overrides; reset clears them for that store only. Reuse the same catalog, forms, reports and dashboard. No forks, new SKU identity rules, data rewrites, hidden required fields, permission grants or tax/stock policy changes.

## 5. Persistence and code map

Use [spec 04](04-database.md) conventions in schema `rsl`. No new triggers.

- `entry_visibility text NOT NULL DEFAULT 'authorized' CHECK (entry_visibility IN ('authorized','internal'))` on `rsl_sales`, `rsl_sale_returns`, `rsl_customer_receipts`, `rsl_purchase_bills`, `rsl_purchase_returns`, `rsl_supplier_payments`, `rsl_supplier_credit_notes`, `rsl_supplier_deposits`, `rsl_expenses`, `rsl_stock_adjustments`, `rsl_stock_counts`, `rsl_party_opening_balances`. Backfill existing rows as authorized. Copy to `rsl_stock_movements`, `rsl_party_ledger_entries`, `rsl_settlements`, `rsl_item_price_history` and `rsl_audit_logs` at insertion. Other children join through the scoped parent. Index hot reads by org, store, visibility and date where present. (P01: `rsl_audit_logs` only; the other tables arrive with their phases.)
- `rsl_owner_pins`: `id`, `org_id`, `user_id`, `pin_hash`, `updated_at`; unique `(org_id,user_id)`. Throttling is in `rsl_auth_rate_limits`.
- `rsl_ledger_unlocks`: `id`, `org_id`, `user_id`, `session_id` FK `rsl_auth_sessions.id`, `store_id` (null only for overview), `purpose` (`views`, `complete_export` or `day_reconciliation`), `view` (`internal` or `consolidated`, chosen server-side), `created_at`, `expires_at`, `revoked_at`. Check exact scope and purpose, never treat null as wildcard.

| Concern | Entry point |
|---|---|
| PIN and grant tables | `src/core/auth/schema.ts` (`ownerPins`, `ledgerUnlocks`) |
| PIN and grant services | `src/modules/tenancy/ledger-access.ts`: `setOwnerPin`, `unlockLedger`, `switchLedgerView`, `lockLedger`, `clearOwnerPin`, `getLedgerStatus`, `UNLOCK_MINUTES` |
| Actions and input rules | `src/modules/tenancy/ledger-actions.ts`, `ledger-validators.ts` (`PIN_LENGTH`, `ownerPinSchema`, `unlockSchema`) |
| Request policy and predicates | `src/core/auth/ledger-access.ts#findLiveGrant`, `resolveEntryView` (sets `ctx.entryView` in `core/context/tenant.ts`; revokes on a store switch), `requireLedgerAccess` (recheck when posting), `src/core/db/scope.ts#scopeEntryVisibility` |
| Toggle and presets | `src/core/entitlements/registry.ts`, `src/modules/tenancy/service/organizations.ts#updateEntitlements`, `src/core/settings/registry.ts`, `src/core/settings/store-profile.ts#resolveStoreProfile` |
| UI | `src/components/layout/ledger-view-switcher.tsx`, `src/modules/platform-admin/components/owner-pin-list.tsx`, `src/modules/tenancy/components/store-profile-form.tsx` |
| Reporting (P08) | `src/modules/analytics/queries/kpis.ts`, `src/modules/analytics/report-registry.ts` → [dashboard and report routes](modules/analytics-and-reports.md#5-code-map) |

**Acceptance:** Test direct-ID and export denial, expired/cross-store grants, disable/re-enable with history, mixed-day close, full stock and GST reconciliation, and two stores with different presets sharing one catalog.

## 6. P01 status and deviations

- A grant is usable only while it is newer than the last change of the entitlement, membership, PIN and password rows.
  These **implicit revocations take effect at once but are not audited separately** (the change itself is audited).
  PIN change and clear also set `revoked_at`.
- Only the `views` purpose is used. `requireLedgerAccess(tx, ctx, visibility)` rechecks the grant when an internal
  inventory document is posted or cancelled (P03); `complete_export` and `day_reconciliation` (§2.5, §3) come with later
  phases.
- **Suspended organizations can still unlock:** unlocking changes what an owner reads, not business data.
- **Switching store locks on the server:** when a store is requested, `resolveEntryView` revokes this session's grant
  of the organization for any other store or the overview (`revokedAt`, audited as `ledger.lock`). Requests without a
  store (overview, settings) revoke nothing, so a full page load of them leaves a store grant in place (it never applies
  there). The top bar (`ledger-view-switcher.tsx`) also locks and reloads on an in-app scope switch, to drop client
  state. Anything that renders another store's page on the server counts as a request for it, so do not prefetch one.
- Store profiles are stored and editable. Catalog columns and dashboard cards use `resolveStoreProfile` from P02 and P08.
