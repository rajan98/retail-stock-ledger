# Module: Platform admin (SaaS console)

**Folder:** `src/modules/platform-admin` · **Phase:** 01 (core), 08 (platform dashboard) · **Level:** platform

## 1. Purpose
Lets the platform owner (`platform_role='super_admin'`) onboard and manage organizations, their limits and features.

## 2. Features
| Feature | Details |
|---|---|
| Organizations list | name, slug, status, stores used/max, users used/max, created, last activity |
| Create organization | name, slug (auto from name, unique), legal name, contact, status (`trial` + end date, or `active`), entitlements (defaults prefilled) → creates the org → optionally creates the first store → **creates the owner account** (name, email, password; no email is sent). Per-org defaults owned by later modules (walk-in customer, expense categories) are created **lazily on first use** by those modules (`getWalkInCustomer`, `ensureDefaultExpenseCategories`), so tenancy has no dependency on them |
| Organization detail | Tabs: Overview · Entitlements (edit, audited) · Stores (view, create, edit, deactivate) · Members (add, change role and store access, disable, set password, clear owner PIN) · Audit (org) |
| Suspend / reactivate | status change with a reason (audited). Suspended = read-only for members |
| Platform users | list of all users, disable a user (revokes sessions), set a new password, promote to super admin (**needs a new password**, signs the user out) or demote (needs at least 1 remaining) |
| Platform dashboard | see [analytics-and-reports.md](analytics-and-reports.md) §3.3 (Phase 08) |
| Data export / delete (on request) | Procedure: `pg_dump --schema=rsl` filtered by org via a script (backlog). Deletion = suspend + anonymize customer PII + documented in a change record |

## 3. Rules
- `ledger.internal` starts off for every org. Explain history retention and revoke grants on changes.
  [Spec 11](../11-restricted-access-and-store-profiles.md) covers the `rsl_org_entitlements` switch and owner-only unlock.
- Every platform action requires `platform_role='super_admin'` (`defineAction({ scope: 'platform' })`), every page
  `requireSuperAdminPage()` (others get 404), and every service and query `assertSuperAdmin`.
- Organization changes reuse the tenancy services with `platformActor(user, orgId)`. There is no second implementation.
- Every change is written to `rsl_audit_logs` with `org_id` of the affected org (null for platform-wide account changes).
- Accounts (`/platform/users`): nobody disables their own account or removes their own super admin role; at least one
  active super admin remains; the **only active owner of an org cannot be disabled**; the console **cannot set the
  signed-in admin's own password** (use `/account/password`). Disabling revokes sessions.
- Only the super admin adds an **existing account** to an organization (new organization's owner, or the Members tab),
  always with a new password ([Spec 05 §1.1](../05-auth-tenancy-rbac.md#11-account-management)). "Keeps an active owner"
  is checked by `tenancy.assertAccountNotOnlyOwner`.
- Audit screens show only `authorized` entries (never restricted ones) and never the `before`/`after` payloads.
- Lowering `stores.max`/`users.max` below current usage is allowed (it blocks new creations only) and the UI warns.
- The super admin cannot read an org's business data through the tenant UI unless also a member (impersonation is backlog and must be audited).

## 4. Routes
| Route | Screen |
|---|---|
| `/platform` | Organization counts by status (full dashboard in Phase 08) |
| `/platform/orgs`, `/platform/orgs/new` | List; create |
| `/platform/orgs/[orgId]` | Overview: status (suspend/reactivate), profile, notes |
| `/platform/orgs/[orgId]/entitlements` | Limits and features |
| `/platform/orgs/[orgId]/stores`, `…/stores/new`, `…/stores/[storeId]` | Stores: list, create, edit, activate |
| `/platform/orgs/[orgId]/members` | Members and owner PINs |
| `/platform/orgs/[orgId]/audit` | Org audit log |
| `/platform/users` | All accounts |
| `/platform/audit` | Audit log of all orgs |

## 5. Code map
| Concern | File |
|---|---|
| Account services (`setUserStatus`, `setUserPassword`, `setSuperAdmin`) | `src/modules/platform-admin/service.ts` |
| Actions (`createOrganizationAction`, `…ForOrgAction`, `clearOwnerPinAction`, `setUser…Action`) | `src/modules/platform-admin/actions.ts` |
| Queries | `src/modules/platform-admin/queries.ts` |
| Types and validators | `src/modules/platform-admin/types.ts`, `validators.ts` (`forOrg`) |
| UI | `src/modules/platform-admin/components/*`; org forms come from `src/modules/tenancy/components/` |
| Organization lifecycle | `src/modules/tenancy/service/`, list query `tenancy/queries.ts#listOrganizations` |
| Routes and layouts | `src/app/(platform)/layout.tsx`, `src/app/(platform)/platform/**` (`orgs/[orgId]/load-org.ts`) |
| Tests | `src/modules/platform-admin/__tests__/platform-admin.int.test.ts`, `tests/e2e/onboarding.spec.ts` |
