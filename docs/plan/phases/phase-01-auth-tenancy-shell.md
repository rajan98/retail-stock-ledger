# P01: Auth, tenancy, RBAC, platform admin and app shell

- **Goal:** users can log in. The super admin onboards orgs with entitlements. Owners manage stores and users. Everyone
  lands in a store workspace with a working store switcher. All authorization plumbing (`defineAction`) exists.
- **Depends on:** P00 · **Parallel:** no (lane B may start P09-T01..T03 only after P01 is merged)
- **Read first:** [05-auth-tenancy-rbac.md](../../spec/05-auth-tenancy-rbac.md), [modules/platform-admin.md](../../spec/modules/platform-admin.md),
  [06-ui-ux.md](../../spec/06-ui-ux.md), [09-security.md](../../spec/09-security.md), ADR-0005, ADR-0010
- **Owned paths:** `src/core/{auth,context,actions,entitlements,settings,audit,db/scope.ts}`, `src/modules/{tenancy,platform-admin}`,
  `src/components/{layout,shared}`, `src/hooks`, `src/app/(public)`, `src/app/(platform)`, `src/app/(tenant)/app/[orgSlug]/settings`, `scripts/create-super-admin.ts`

## Tasks

### P01-T01 Authentication
1. Schemas: `rsl_users`, `rsl_auth_sessions`, `rsl_auth_accounts`, `rsl_auth_verifications` (camelCase TS keys that match
   Better Auth field names, snake_case columns). User additional fields: `platformRole`, `status`, `lastLoginAt`.
2. `src/core/auth/provider.ts` (`AuthProvider` interface) + `src/core/auth/better-auth/` (config: drizzle adapter with
   `modelName`s, UUID v7 ids, email+password, DB rate limiting, cookie settings, `trustedOrigins` from `NEXT_PUBLIC_SITE_URL`, secret from `BETTER_AUTH_SECRET`).
   **Verify** custom id generation and table mapping work with the pinned Better Auth version. Record findings in the change record.
3. `src/app/api/auth/[...all]/route.ts` delegates to `getAuth().handler`.
4. Keep Better Auth sign-up and email-reset endpoints disabled; no email code ([ADR-0013](../../adr/0013-admin-provisioned-accounts.md)).
5. Pages: `/login`, `/account/password`. Logout in the user menu. Disabled users cannot log in.
6. `scripts/create-super-admin.ts` (`pnpm rsl:create-super-admin`, also resets that admin's password). It reads the
   optional `ADMIN_EMAIL` / `ADMIN_PASSWORD` and prompts for unset values
   ([Spec 05 §1](../../spec/05-auth-tenancy-rbac.md#1-authentication)).

### P01-T02 Tenancy data and authorization plumbing
1. Schemas: `rsl_organizations`, `rsl_org_entitlements`, `rsl_stores`, `rsl_memberships`, `rsl_membership_stores`,
   `rsl_settings`, `rsl_audit_logs` (+ append-only trigger migration for audit logs, + updated_at triggers).
2. `core/auth/permissions.ts` (`PERMISSIONS`, `ROLE_PERMISSIONS` = the matrix in spec 05 §3), `requirePermission`, `hasPermission`.
3. `core/context`: `RequestContext`, `getRequestContext()`, `resolveTenant(orgSlug, storeCode)` (single query, 404 on no access).
4. `core/actions`: `defineAction({ input, permission, entitlement?, platform?, scope: 'store'|'org'|'platform'|'user' })`, `defineRoute()`,
   `ActionResult`. It handles suspended orgs (read-only).
5. `core/entitlements` (registry per spec 05 §4, `requireEntitlement`, `getLimit`), `core/settings` (registry per spec 05 §5,
   `getSetting`, `setSetting`), `core/audit` (`recordAudit`), `core/db/scope.ts`.
6. **Tests:** permission matrix (table-driven), tenant isolation helpers, entitlement limits, suspended org read-only, settings resolution order.

### P01-T03 App shell and shared UI foundation
1. `src/components/layout/`: `AppShell`, `TopBar` (store switcher, search placeholder, quick actions, user menu; quick actions are deferred until their pages exist), `SideNav`
   (from `nav-config.ts` with permission and entitlement filters), `MobileNav`, `StoreSwitcher` (same sub-path navigation, last store cookie).
2. Routes: `/app` (redirect logic), `/app/[orgSlug]/[storeCode]` (empty dashboard placeholder), `/app/no-access`.
3. Shared components: `PageHeader`, `DataTable` (server pagination, sort, filters via nuqs, mobile card mode), `PermissionGate`,
   `FeatureGate`, `ConfirmDialog`, `EmptyState`, `StatusBadge`, `MoneyText`, `QtyText`, `DateText`. Hook `useActionForm`, `useStoreContext`.

### P01-T04 Org self-service screens
`/app/[orgSlug]/settings`: Organization profile · Stores (create within `stores.max`, edit incl. GST registration type,
state, timezone, doc prefix, invoice footer, bank/UPI; GSTIN required unless unregistered) · Users (create with password,
role and store access within `users.max`, change role, set password, disable, per
[Spec 05 §1.1](../../spec/05-auth-tenancy-rbac.md#11-account-management)) · Store settings (form generated from the
settings registry). Owner rules (≥ 1 owner) and cashier store assignment enforced.

### P01-T05 Platform admin console
`/platform/*` per [modules/platform-admin.md](../../spec/modules/platform-admin.md): orgs list, create org (+ optional first
store + owner account), org detail (entitlements editor, stores, members, audit), suspend/reactivate, platform users.

### P01-T06 Restricted access and store profiles
Implement [Spec 11](../../spec/11-restricted-access-and-store-profiles.md) §2, §4–5: entitlement editor, PIN and grant
tables, scoped request checks, owner menu, store presets and overrides. Include `entry_visibility` on audit rows.
Use synthetic entries to test predicates before business documents exist. Hand off the policy to both lanes.

## Acceptance criteria
- [x] Default-off, non-owner denial, PIN throttling, expiry, lock, store switch and disable/re-enable tested server-side.
- [x] Changing or resetting one store profile leaves another store and all permissions unchanged.
- [x] E2E journeys 1 and 2 from [08-testing-and-quality.md §3](../../spec/08-testing-and-quality.md) pass.
- [x] A user with stores in 2 orgs can switch between all of them. A cashier limited to one store cannot open the other (404).
- [x] Creating a store beyond `stores.max` or a user beyond `users.max` fails with `LIMIT_REACHED` (UI message).
- [x] An org admin cannot set an owner's password, or that of a user who also belongs to another org.
- [ ] Every mutation is written through `defineAction` and audited.
  _(Exceptions: `signInAction` and `signOutAction` do not use `defineAction`; both are audited. No test sweeps every action.)_
- [x] Login rate limiting works (6th attempt blocked).

## Docs to update
05-auth-tenancy-rbac, modules/platform-admin, 06-ui-ux (if layout deviates), 07 registry, 04-database (final columns), STATUS, change records, CHANGELOG.

## Handoff notes
**Built:** T01–T06 ([change record](../../changes/2026-12-31-006-p01-auth-tenancy.md)). Migrations `0002`–`0006`. Status: in review.
Find code in the [shared code registry](../../spec/07-shared-code-registry.md) and [Spec 05 §6](../../spec/05-auth-tenancy-rbac.md#6-code-map).

**What P02 needs to know**
- **Actions:** `defineAction({ scope: 'store' | 'org', permission, entitlement?, readOnly?, input, handler(ctx, input) })`
  returns `(tenant: { orgSlug, storeCode? }, input) => Promise<ActionResult<R>>`. Scope `platform`/`user` returns
  `(input) => …` with a `UserContext`. The handler calls `revalidatePath`. Services open `withTransaction(ctx, …)` and
  call `recordAudit(tx, ctx, { action: 'item.create', entityType, entityId, summary, before, after })`.
- **Pages:** `await getRequestContext(orgSlug, storeCode?)`, then check the permission yourself (`hasPermission`, else
  `notFound()`). `ctx` has `db`, `orgId`, `storeId`, `permissions`, `entitlements`, `entryView`.
- **Scoping:** `scopeOrg(table, ctx)` / `scopeStore(table, ctx)` on every query; add `scopeEntryVisibility(table, ctx)` on
  tables with `entry_visibility` (helpers `entryVisibility()`, `entryVisibilityCheck()`). Catalog tables are org-level.
- **New tables:** export from `src/core/db/schema.ts`, add `updated_at` triggers in a custom migration.
- **UI:** `DataTable` + `createDataTableColumnHelper` (columns at module scope); the server page reads the URL with
  `parseTableParams`. The tenant layout already provides `NuqsAdapter`. Forms use `useActionForm` +
  `components/shared/form/form-fields.tsx`; confirmations `ConfirmDialog` (`ActionConfirmDialog` when it runs a server
  action); headers `PageHeader`. Search filters use `containsPattern`.
- **Navigation:** add entries to `NAV_ITEMS` in `components/layout/nav-config.ts`.
- **Entitlements and settings:** `requireEntitlement`/`getLimit`; `getSetting({ db, orgId, storeId }, key)`. Item columns
  follow `resolveStoreProfile(profile, overrides)`.
- **Imports:** from other modules use `@/modules/<m>` (server) or its `actions`/`validators`/`types` files (client).
- **Tests:** `*.int.test.ts` runs on the embedded database; call `truncateRsl()` in `beforeAll` and build data with
  `src/modules/tenancy/__tests__/fixtures.ts` (`createSuperAdmin`, `setupOrg`, `userContext`, `contextFor`).

**Deviations:** [Spec 11 §6](../../spec/11-restricted-access-and-store-profiles.md#6-p01-status-and-deviations); table
definitions of tenancy are in `core`; open code gaps in [STATUS](../STATUS.md).
