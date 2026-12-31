# ADR-0010: Tenant (org/store) in the URL path

- **Status:** Accepted
- **Date:** 2026-12-31
- **Related:** [05-auth-tenancy-rbac.md §2](../spec/05-auth-tenancy-rbac.md)

## Context
Users switch between stores (and orgs) from the top bar. Hidden "active store" session state causes cross-store mistakes when
multiple tabs are open.

## Decision
Routes are `/app/[orgSlug]/[storeCode]/…` (store scope) and `/app/[orgSlug]/settings/…` (org scope). Each request resolves and
authorizes the tenant from the path. The last-used store is remembered in a cookie only for the `/app` redirect.

## Alternatives considered
| Option | Why not |
|---|---|
| Active store in session/cookie | Multi-tab confusion. Links are not shareable |
| Subdomain per org | DNS/SSL complexity on Workers. Not needed at this scale |

## Consequences
+ Explicit, shareable, testable. − Slightly longer URLs.
