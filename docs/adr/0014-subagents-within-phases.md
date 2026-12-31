# ADR-0014: Parallel subagents inside a phase

- **Status:** Accepted
- **Date:** 2026-12-31
- **Related:** extends [ADR-0011](0011-sequential-phases-optional-parallel-lanes.md); [plan §8](../plan/development-plan.md#8-parallel-subagents-inside-a-phase)

## Context
The owner wants several subagents to speed up implementation. Phases depend on each other, but each phase has parts that
do not overlap.

## Decision
Phases still run in order. Inside a phase, one orchestrating session runs: a serial **contract** step, a **parallel** step
with disjoint file ownership, then a serial **integration** step. Subagents may share the orchestrator's working folder
only under the rules in [plan §8](../plan/development-plan.md#8-parallel-subagents-inside-a-phase).

## Alternatives considered
| Option | Why not |
|---|---|
| Run independent phases in parallel from the start | Later phases need tables and APIs that do not exist yet |
| One worktree per subagent | Many merges and migration renumbering for small units |

## Consequences
+ Faster UI, pure-logic and report work. − The orchestrator must define file ownership and contracts before spawning.
