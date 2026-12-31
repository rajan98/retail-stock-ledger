---
name: rsl-feature-change
description: Procedure for any change to Retail Stock Ledger that is not a planned phase task - bug fixes, small enhancements, refactors, UI tweaks, new reports. Explains how to locate the right code from the spec, avoid duplication, test, and document. Use for "fix…", "change…", "add a small…", "why does X…" requests.
---

# Make a change (outside the phase plan)

Written so that even a small model can follow it safely. Do every step.

## 1. Classify
| Type | Examples | Extra rule |
|---|---|---|
| Bug fix | wrong total, crash, wrong permission | Write a **failing test first** that reproduces it |
| Small enhancement | new column, new filter, label change | Must fit an existing module. Otherwise use the `rsl-planner` agent |
| Refactor | extract duplicate code | No behavior change. Tests must pass before and after |
| New feature (bigger) | new document type, new module | **Stop.** Use the `rsl-planner` agent to write the spec + phase brief first |

## 2. Locate the code (do not grep blindly)
1. `docs/README.md` → find the module.
2. Open the module spec → **Code map** section → exact files.
3. `docs/spec/07-shared-code-registry.md` → find existing functions and components you should reuse.
4. `docs/changes/` → search for earlier records that touched the same files (history and reasons).
5. Only now open the code files.

## 3. Check the rules that usually matter
- Money and qty through `D()`. Tax through `computeLine`/`computeDocumentTotals`. Stock through `recordStockMovements`.
  Party money through `postPartyLedger`/`allocateSettlement`.
- Every action through `defineAction` with a permission. Every query tenant-scoped.
- Posted documents are not edited (cancel + reverse). Ledgers are append-only.
- No new trigger, function or vendor SDK without an ADR.
- If the same logic exists twice, extract it to the shared location (update the registry).

## 4. Implement and test
- Minimal, focused change. Keep naming and structure consistent with neighbouring code.
- Add or adjust tests (see `docs/spec/08-testing-and-quality.md`). Run `pnpm lint && pnpm typecheck && pnpm test`.
- DB change? Follow the `rsl-db-migration` skill.

## 5. Document (mandatory)
Follow the `rsl-documentation` skill: update the spec section that describes the behavior (if behavior changed), the module
**Code map** (if files moved or were added), the registry (if shared code changed), the change record, and the CHANGELOG line.

## 6. Report
Tell the user: root cause (for bugs), what changed, files touched, tests run, docs updated.
