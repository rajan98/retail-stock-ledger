# Development plan

> How to use this: the user (or an orchestrating agent) gives a model **one phase task at a time**, e.g.
> *"Use the rsl-implement-phase skill to implement P03-T02."* Each phase brief in [phases/](phases/) is self-contained:
> goal, prerequisites, tasks, acceptance criteria, tests and docs to update. Progress is tracked in [STATUS.md](STATUS.md).

## 1. Phase map

| Phase | Name | Depends on | Size (sessions*) | Outcome |
|---|---|---|---|---|
| [P00](phases/phase-00-foundation.md) | Foundation and tooling | – | 2–3 | Repo scaffold, core libs, DB bootstrap and migrations, manual CI, lint rules, `/api/health` running locally |
| [P01](phases/phase-01-auth-tenancy-shell.md) | Auth, tenancy, RBAC, platform admin, app shell | P00 | 4–5 | Login, orgs, stores, users, roles, entitlements, settings, store switcher, audit |
| [P02](phases/phase-02-catalog.md) | Catalog | P01 | 3 | Items, brands, categories, groups, units, aliases, store pricing, price history, item search |
| [P03](phases/phase-03-inventory-core.md) | Inventory core + document infrastructure | P02 | 4 | Stock ledger, WAC, numbering, period lock, tax engine, lines editor, adjustments, opening stock, counts |
| [P04](phases/phase-04-parties-ledger.md) | Parties and party ledger | P03 | 3 | Suppliers, customers, walk-in, party ledger, settlements, opening balances, statements, aging |
| [P05](phases/phase-05-purchasing.md) | Purchasing | P04 | 4 | Purchase bills, returns, supplier payments, credit notes, deposits |
| [P06](phases/phase-06-sales-invoicing.md) | Sales and invoicing | P04 | 5 | POS, daily summary, returns, receipts, printing, WhatsApp share |
| [P07](phases/phase-07-cash-expenses.md) | Cash and expenses | P06 | 2 | Expenses, day closing, day lock |
| [P08](phases/phase-08-analytics-reports.md) | Dashboards, reports and exports | P05, P06, P07 | 4 | Store, org and platform dashboards, ~20 reports, CSV/XLSX export |
| [P09](phases/phase-09-media-storage.md) | Media and storage | P01 (+ P02/P05/P07 for UI hooks) | 2 | Storage adapter, item images, bill/expense attachments, quotas |
| [P10](phases/phase-10-data-import.md) | Data import and onboarding | P02, P03, P04 | 3 | Import wizard, templates, legacy Excel extraction procedure |
| [P11](phases/phase-11-hardening-go-live.md) | Hardening and go-live | all | 3 | Security review, performance, backups, runbooks, UAT with the first client |

\* A "session" = one focused chat session completing 1–2 tasks with tests and docs. These are estimates only.

## 2. Recommended order (sequential, the default)

**Required across lanes:** read [Spec 11](../spec/11-restricted-access-and-store-profiles.md) before P01 onward.
P01-T06 provides access controls and profiles. P02 applies presets to catalog forms and protects alias/history reads.
P03–P06 classify documents and effects at creation; test inherited visibility and scoped allocations in both lanes.
P07 tests mixed-day reconciliation. P08 scopes every dashboard/export and applies card order. P09 checks attachments
against their parent; P10 rejects visibility columns. P11 verifies the full scenario below before release.

**Release check:** Post one authorized and one internal sale. Staff see only the first, including via search
and export. An unlocked owner sees the second in Internal and both once in Consolidated, GST and audit.
Physical stock and drawer reconciliation include both. Disable the feature and verify complete history is recoverable.
Switch between stores with different profiles and confirm their layouts, access and catalog data remain independent as specified.

```
P00 → P01 → P02 → P03 → P04 → P05 → P06 → P07 → P08 → P09 → P10 → P11
```

## 3. Dependency graph and parallel windows

```mermaid
graph LR
  P00 --> P01 --> P02 --> P03 --> P04
  P04 --> P05
  P04 --> P06
  P06 --> P07
  P05 --> P08
  P07 --> P08
  P01 -.lane B.-> P09
  P04 --> P10
  P08 --> P11
  P09 --> P11
  P10 --> P11
```

| Window | Lane A (main chat) | Lane B (second chat) | Why it is safe |
|---|---|---|---|
| W1 (after P01 is merged) | P02 → P03 → P04 | **P09 tasks T01–T03** (storage adapter, media table and service, uploader component) | P09 core touches only `src/core/storage`, `src/modules/media`, and `src/components/shared/media`. Entity hooks (item image, bill photo) are done later in T04 after P02/P05 merge |
| W2 (after P04 is merged) | **P05 Purchasing** | **P06 Sales** | Separate modules and routes. Both use only the already-merged inventory/parties/core APIs |
| W3 (after P06 is merged) | **P07 Cash** → P08 | **P10 Data import** | Import touches only its own module plus public APIs of catalog/inventory/parties |

If in doubt, **do not parallelize**. The time saved is small compared to the cost of a broken merge.

## 4. Per-phase workflow (both lanes)

1. Read `AGENTS.md`, the phase brief, the related specs, and `STATUS.md`. Load the `rsl-implement-phase` skill.
2. Create a branch `phase/PNN-short-name` (lane B: in its own **git worktree**, see §5).
3. Implement tasks in order. After each task: tests → docs → change record → STATUS update → commit.
4. At phase end: all acceptance criteria are checked, the reviewer agent (`rsl-reviewer`) has reviewed, then a PR to `main`,
   quality gates green ([08 §4](../spec/08-testing-and-quality.md#4-quality-gates-local-before-committing-ci-manual)), merge.

## 5. Rules for parallel lanes

1. **Worktrees:** `git worktree add ../rsl-laneB -b phase/P06-sales main`. Each chat session opens its own folder.
   Never run two chat sessions in the same working folder (subagents of one session are covered by §8).
   Tests use their own embedded database per run, so lanes can test at the same time (with `*_TEST` URLs set, each
   lane needs its own test database).
2. **Folder ownership:** a lane edits only the folders listed in its phase brief under "Owned paths". Changes needed in
   `src/core/**`, `src/components/shared/**` or another module must be **small and additive** (new exports only). Note them in
   the change record under "Shared files touched".
3. **Migrations (most important):** both lanes may generate migrations on their branch. Before merging the **second** lane:
   1. rebase on `main` (which now contains the first lane's migrations);
   2. **delete the lane's own generated migration SQL files and their journal/snapshot entries** (`db/migrations/meta`);
   3. run `pnpm db:generate` again so the lane's migration is numbered after main's;
   4. re-apply custom SQL migrations if any (copy their content into new `--custom` files);
   5. run `pnpm db:migrate` on a fresh local DB and the full test suite.
4. **Known shared, additive conflict points** (resolve by keeping both sides): `src/core/db/schema.ts` (barrel exports),
   `src/components/layout/nav-config.ts`, `src/core/auth/permissions.ts`, `docs/spec/07-shared-code-registry.md`,
   `docs/spec/04-database.md`, `CHANGELOG.md`, `docs/plan/STATUS.md`.
5. **Merge order:** whichever lane finishes first merges first. The other lane rebases following rule 3.
6. **No cross-lane dependencies:** lane B must never import code that lane A is still building.

## 6. Quality bar per phase
- All acceptance criteria are met, with tests for the business rules in the phase.
- Docs updated per the [AGENTS.md](../../AGENTS.md) §5 matrix. The module spec "Code map" matches the real files.
- No TODOs left without an entry in STATUS.md "Known gaps".

## 7. Backlog (after v1; each item gets a spec section + phase brief via the `rsl-planner` agent)
- Barcode scanning (camera + USB scanner) and label printing
- Purchase orders and reorder workflow (suggested PO → send to supplier → receive against PO)
- Stock transfers between stores of the same org (`transfer_out`/`transfer_in` movements already reserved)
- Tinting machine: colorant consumption per tinted litre (recipes/BOM)
- Painter/contractor loyalty points, commissions
- Offline-capable POS (PWA + sync queue)
- Email (Google likely): invitations and self-service password reset
- Tally / Busy export. GST e-invoice / e-way bill integration
- WhatsApp Business API messages (invoice, dues reminders)
- Scheme credit-note calculator (₹/kg × qty in a period)
- SaaS subscription billing, plans and payment gateway
- Super-admin impersonation (audited)
- Summary tables for analytics at scale
- GCP migration (skills already prepared)

## 8. Parallel subagents inside a phase
One orchestrating session runs each phase ([ADR-0014](../adr/0014-subagents-within-phases.md)):

1. **Contract (serial):** all schema files and migrations for the phase, `types.ts`, `validators.ts`, exported signatures,
   and dependency installs. Commit before spawning.
2. **Parallel units (at most 3 at once):** each subagent gets its task ids, an explicit list of files/folders it owns,
   and the contract. It runs typecheck, lint and unit tests for its files only.
3. **Integration (serial):** wire up, run all gates, integration and E2E tests, docs, then `rsl-reviewer`.

Subagents never run git, install packages, generate or apply migrations, run integration/E2E tests, or edit shared files
(`package.json`, schema barrel, `nav-config.ts`, `permissions.ts`, registry, `STATUS.md`, `CHANGELOG.md`). They report
needed changes to the orchestrator. Typecheck errors in another unit's files are reported, not fixed.

| Phase | Contract (serial) | Parallel units | Integration extras |
|---|---|---|---|
| P00 | T01 scaffold; `env`, `errors` | money + dates + ids + logger · T03 DB plumbing · T04 CI, lint, health route | isolation test, health check |
| P01 | T02 schemas + authorization plumbing (incl. auth tables) | wave 1: T01 auth · T03 shell. wave 2: T04 · T05 · T06 | E2E 1–2 |
| P02 | all catalog tables; name and alias helpers | T01 masters · T02 + T04 items and prices · T03 search and inputs | |
| P03 | all tables; T01 signatures | wave 1: tax + numbering + lock · T02 ledger. wave 2: document UI + adjustments · stock views + counts | invariants, concurrency |
| P04 | T02 ledger and settlements | T01 masters · T03 statements/aging · shared money components | |
| P05 | tables; T02 posting service | bill editor · payments, credit notes, deposits · returns | E2E 3, 6 |
| P06 | tables; T01 sale service | T02 POS · T03 print/share · T04 + T05 summary, returns, receipts | E2E 4, 5, 8 |
| P07 | tables | T01 expenses · T02 day closing | E2E 7 |
| P08 | T01 report infrastructure | T02 dashboards · T03 reports · T04 reports | reconciliation |
| P09 | adapter interface | T01 adapter · T03 components; then T02; then T04 | |
| P10 | T01 wizard foundation | T02 masters · T03 opening data · T04 extractor | E2E 9 |
| P11 | – | T01 security · T02 performance · T03 operations | T04 UAT |

P05 and P06 can be done as two lanes (§3, W2) or one after the other with the units above.
