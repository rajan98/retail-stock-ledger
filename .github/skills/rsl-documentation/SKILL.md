---
name: rsl-documentation
description: How to document every Retail Stock Ledger change - change records, CHANGELOG lines, spec updates, shared code registry, ADRs, STATUS and phase handoff notes - so any future model (weak or strong) can understand and locate code from the docs alone. Use at the end of every change and whenever writing or editing docs.
---

# Documentation procedure

Docs are the project's memory. A future model will read **only** the docs to find the code it must change. Write for
a careful but literal reader: exact names, exact paths, no ambiguity.

## 1. What to update (matrix from AGENTS.md §5)
| You changed… | Update |
|---|---|
| Table/column/index/trigger | `docs/spec/04-database.md` + module spec "Tables" |
| Business rule/calculation | Module spec "Business rules" (+ `02-domain-model.md` if cross-module) |
| Route/screen | Module spec "Screens and routes" (+ `06-ui-ux.md` for layout or navigation) |
| Permission/role/entitlement/setting | `05-auth-tenancy-rbac.md` |
| Shared function/component | `07-shared-code-registry.md` (path, purpose, used by, status) |
| Env var/deploy/vendor | `10-deployment-and-environments.md` + related skill |
| Architecture decision | New ADR + link from `03-architecture.md` / relevant spec |
| Anything | Change record + CHANGELOG line (+ STATUS if it was a phase task) |

## 2. Change record
1. Copy `docs/changes/_template.md` → `docs/changes/YYYY-MM-DD-NNN-<slug>.md` (NNN = next counter for the day).
2. Fill all sections. "Files touched" lists **every** path with the kind of change. "Spec / docs updated" lists sections.
3. Add the row to the index table in `docs/changes/README.md` (newest first).
4. Add the CHANGELOG line under `## [Unreleased]` in the right group: `- <summary> ([change record](docs/changes/<file>.md))`.

## 3. Module spec "Code map"
Always keep it accurate: concern → exact file path (and the function name for important entry points). When you add a file
that holds logic, add it here.

## 4. ADR
Write one when choosing or replacing a dependency or vendor, adding any DB function/trigger/view, changing layering or
module boundaries, changing the tenancy, auth or security model, or changing any AGENTS.md golden rule.
Copy `docs/adr/0000-template.md` → next number. Add it to the `docs/adr/README.md` table. Superseding = new ADR + mark the old one.

## 5. STATUS and handoff
- `docs/plan/STATUS.md`: phase status, current/next task, open questions, decisions, known gaps.
- Phase end: fill "Handoff notes" in the phase brief: built items, deviations from the spec (and where the spec was updated),
  gotchas, and instructions for the next phase.

## 6. Writing style
- Use present tense, write short sentences, and prefer tables and numbered rules.
- Use real identifiers in backticks: `rsl_purchase_bills.balance_due`, `src/modules/sales/service/sales.ts#postSale`.
- No secrets, client data, amounts from client files, or personal data. The repo is public.
- Use relative links between docs.
- If the code and the spec disagree, fix one of them in the same change and say which in the change record.
