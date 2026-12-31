# Module: Platform admin (SaaS console)

**Folder:** `src/modules/platform-admin` · **Phase:** 01 (core), 08 (platform dashboard) · **Level:** platform

## 1. Purpose
Lets the platform owner (`platform_role='super_admin'`) onboard and manage organizations, their limits and features.

## 2. Features
| Feature | Details |
|---|---|
| Organizations list | name, slug, status, stores used/max, users used/max, created, last activity |
| Create organization | name, slug (auto from name, unique), legal name, contact, status (`trial` + end date, or `active`), entitlements (defaults prefilled) → creates the org → optionally creates the first store → **creates the owner account** (name, email, password; no email is sent). Per-org defaults owned by later modules (walk-in customer, expense categories) are created **lazily on first use** by those modules (`getWalkInCustomer`, `ensureDefaultExpenseCategories`), so tenancy has no dependency on them |
| Organization detail | Tabs: Overview · Entitlements (edit, audited) · Stores (view, deactivate) · Members (add, view, disable, set password, clear owner PIN) · Audit (org) |
| Suspend / reactivate | status change with a reason (audited). Suspended = read-only for members |
| Platform users | list of all users, disable a user (revokes sessions), set a new password, promote/demote super admin (needs at least 1 remaining) |
| Platform dashboard | see [analytics-and-reports.md](analytics-and-reports.md) §3.3 (Phase 08) |
| Data export / delete (on request) | Procedure: `pg_dump --schema=rsl` filtered by org via a script (backlog). Deletion = suspend + anonymize customer PII + documented in a change record |

## 3. Rules
- `ledger.internal` starts off for every org. Explain history retention and revoke grants on changes.
  [Spec 11](../11-restricted-access-and-store-profiles.md) covers the `rsl_org_entitlements` switch and owner-only unlock.
- Every platform action requires `platform_role='super_admin'` (checked by `defineAction({ platform: true })`).
- Every change is written to `rsl_audit_logs` with `org_id` of the affected org.
- Lowering `stores.max`/`users.max` below current usage is allowed (it blocks new creations only) and the UI warns.
- The super admin cannot read an org's business data through the tenant UI unless also a member (impersonation is backlog and must be audited).

## 4. Routes
`/platform` (dashboard), `/platform/orgs`, `/platform/orgs/new`, `/platform/orgs/[orgId]`, `/platform/users`, `/platform/audit`.

## 5. Code map
| Concern | File |
|---|---|
| Services | `src/modules/platform-admin/service.ts` (uses `tenancy` public API) |
| Queries | `src/modules/platform-admin/queries.ts` |
| UI | `src/modules/platform-admin/components/*` |
| Routes | `src/app/(platform)/platform/**` |
