# ADR-0011: Sequential phases with limited parallel lanes

- **Status:** Accepted
- **Date:** 2026-12-31
- **Related:** [plan/development-plan.md §5](../plan/development-plan.md)

## Context
Implementation is done by AI chat sessions. Each phase takes a long time, and the owner asked whether two chat instances
can work in parallel, while noting that parallel work can break things.

## Decision
Sequential by default. Parallel work is allowed only in predefined windows where modules do not overlap (e.g., Purchasing ∥
Sales after the shared ledgers exist), using git worktrees, folder ownership, and the migration regeneration rule.

## Consequences
+ Faster delivery where it is safe. − Merge discipline is required (see the plan §5). Shared files have known, additive conflict points.
