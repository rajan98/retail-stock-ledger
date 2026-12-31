# 2026-12-31-002: Restricted views and store profiles

- **Type:** docs
- **Phase / task:** planning before P00
- **Author:** AI assistant using Copilot SDK in VS Code
- **Status:** done (design only)

## Summary
Owners can unlock internal and consolidated views under a default-off organization entitlement.
Store profiles customize the same screens for different retail sectors.

## Approach
[ADR-0012](../adr/0012-restricted-entry-visibility.md) chooses scoped disclosure over separate books.
Real stock, cash, tax and audit stay complete.

## Files touched
Paths below are relative to `docs/` except the root changelog.

| Path | Change |
|---|---|
| `spec/11-restricted-access-and-store-profiles.md`, `adr/0012-restricted-entry-visibility.md` | Added policy and rationale |
| `README.md`, `adr/README.md` | Indexed both |
| `spec/00-product-overview.md`, `spec/02-domain-model.md`, `spec/03-architecture.md` | Scope, invariants, request policy |
| `spec/04-database.md`, `spec/05-auth-tenancy-rbac.md`, `spec/09-security.md` | Persistence, settings and access rules |
| `spec/06-ui-ux.md`, `spec/07-shared-code-registry.md` | Owner menu and planned shared helpers |
| `spec/modules/platform-admin.md`, `spec/modules/catalog.md`, `spec/modules/cash-and-expenses.md`, `spec/modules/analytics-and-reports.md` | Integration rules |
| `plan/development-plan.md`, `plan/phases/phase-01-auth-tenancy-shell.md`, `plan/STATUS.md` | Assigned tasks and release checks |
| `changes/README.md`, `changes/2026-12-31-002-restricted-views.md`, `../CHANGELOG.md` | History |

## Database changes
None applied. Planned columns and grant tables in Spec 11 §5.

## Shared files touched
Documentation only, listed above.

## Spec / docs updated
Spec 11 §§1–5 and linked rules above.

## Tests
Documentation link check only. Behavioral criteria in P01-T06 and development plan §2.

## Follow-ups / known gaps
Implementation remains unstarted per [STATUS](../plan/STATUS.md).
