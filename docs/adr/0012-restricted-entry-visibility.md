# ADR-0012: Restricted entry visibility within one ledger

- **Status:** Accepted
- **Date:** 2026-12-31
- **Related:** [Spec 11](../spec/11-restricted-access-and-store-profiles.md), [RBAC](../spec/05-auth-tenancy-rbac.md), [security](../spec/09-security.md)

## Context

Staff need accurate stock and cash operations without access to every real transaction. Owners need restricted detail and complete accounts. Store type and platform administration are not evidence of authority to read entries.

## Decision

Classify entries as `authorized` or `internal` within one ledger. Apply visibility in server queries and services in addition to tenant scope and RBAC. Only an org owner can unlock Internal or Consolidated through an explicit action and personal PIN. Grants are short-lived, revocable and session- and tenant-bound. Reuse the dashboard; store profiles affect presentation only.

The platform super admin controls `ledger.internal` (default off), not access to the books. Disabling revokes elevated views and stops new internal posting without changing historical classification. Preserve PIN-protected complete export and day reconciliation for owners. Full accounts, GST and audit always cover both classes.

## Alternatives considered

| Option | Pros | Cons | Why not |
|---|---|---|---|
| Separate books | Simple lists | Splits stock, cash and tax records | Cannot guarantee one reconciled account |
| UI-only filter | Little implementation work | Direct reads and aggregates bypass it | Not authorization |
| Permanent owner access | Fewer prompts | Exposes records on unattended sessions | No explicit unlock |

## Consequences

Every new posting and downstream reader must propagate or enforce visibility. Operational balances remain real; physical quantities and statutory numbering can imply activity. Do not fabricate balances or renumber documents to conceal gaps. Test restricted reads and complete reconciliation together.
