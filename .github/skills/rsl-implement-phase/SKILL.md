---
name: rsl-implement-phase
description: Procedure for implementing a phase or a single phase task (e.g. P05-T02) of the Retail Stock Ledger development plan - reading order, scoping, branch/worktree setup, implementation, tests, documentation, STATUS and handoff updates. Use whenever asked to build, continue, or finish a phase/task from docs/plan/phases.
---

# Implement a phase task

## 1. Orient (do not write code yet)
1. Read `AGENTS.md` (rules + Definition of Done).
2. Read `docs/plan/STATUS.md`. Confirm that **all dependency phases are `done`** (see the phase brief "Depends on"). If not,
   stop and tell the user.
3. Read the phase brief `docs/plan/phases/phase-NN-*.md` and every doc in its "Read first" list.
4. Read `docs/spec/07-shared-code-registry.md`. Everything marked for this phase must be built **at that exact path**.
   Everything from earlier phases must be **reused**, never re-implemented.
5. Read the latest 3 change records in `docs/changes/` and the previous phase's "Handoff notes".
6. Pick **one task** (the first not-done task unless the user specified one). Mark it `in progress` in STATUS.md ("Current task").

## 2. Plan
- Write a short plan in the chat: files to create or modify, tables, functions, tests. Map each to the spec.
- If the spec is ambiguous or conflicts with the code, **ask the user** (record the question in STATUS.md "Open questions").
  Never invent business rules.
- Stay inside the brief's **Owned paths**. Shared-file edits must be additive and get listed in the change record.

If you use subagents, follow `docs/plan/development-plan.md` §8. A subagent does only its assigned unit and skips
sections 3, 6 and 7 of this skill; the orchestrator does them.

## 3. Branch
- Lane A: `git checkout -b phase/PNN-<slug>` (or continue the existing phase branch).
- Lane B (parallel window only): work in its own worktree, e.g. `git worktree add ../rsl-laneB -b phase/PNN-<slug> main`.

## 4. Implement (module conventions: `docs/spec/03-architecture.md` §5)
- Schema → `pnpm db:generate` (follow the `rsl-db-migration` skill) → `pnpm db:migrate` on local DB.
- Types/enums → validators (Zod) → service (business rules, `withTransaction`, `recordAudit`) → queries → actions
  (`defineAction` with permission/entitlement) → UI (shared components first) → routes (thin).
- Money/qty/rates: `D()` helpers only. Tenant scoping: `scopeOrg`/`scopeStore` only.
- Ledgers: only through `recordStockMovements` / `postPartyLedger` / `allocateSettlement`.

## 5. Test
- Unit tests for pure logic. Integration tests for services (incl. tenant isolation + permission checks + invariants
  `assertLedgerInvariants`). E2E for the journeys named in the brief.
- Run: `pnpm lint && pnpm typecheck && pnpm test` (+ `pnpm test:e2e` when UI flows are in scope). All must pass.

## 6. Document (mandatory, same commit)
Use the `rsl-documentation` skill:
- Update the module spec (business rules, tables, routes, **code map with real paths**), `04-database.md`, the registry statuses (`planned` → `done`).
- Change record `docs/changes/YYYY-MM-DD-NNN-<slug>.md` + `CHANGELOG.md` line.
- `docs/plan/STATUS.md`: task done, next task, known gaps.
- At **phase end**: fill the phase brief "Handoff notes" (what was built, deviations, gotchas, what the next phase must know)
  and tick the acceptance criteria.

## 7. Commit
Conventional Commits with the module as scope and the task id:
`feat(purchasing): post and cancel purchase bills [P05-T02]`. One task = one or more focused commits. Never commit secrets or `data/`.

## 8. Finish the session
Report to the user: what was done, test results, docs updated, what is next, and any open questions. Suggest running the
`rsl-reviewer` agent before opening the PR at the end of a phase.
