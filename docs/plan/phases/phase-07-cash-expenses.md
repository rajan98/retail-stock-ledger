# P07: Cash and expenses

- **Goal:** expenses and an end-of-day cash closing that locks the day.
- **Depends on:** P06 (cash sales and receipts) and P05 (cash supplier payments)
- **Parallel:** ∥ P10 (window W3)
- **Read first:** [modules/cash-and-expenses.md](../../spec/modules/cash-and-expenses.md), [02-domain-model.md §8](../../spec/02-domain-model.md)
- **Owned paths:** `src/modules/cash`, `src/app/(tenant)/app/[orgSlug]/[storeCode]/{expenses,cash}/**`, `src/app/(tenant)/app/[orgSlug]/settings/expense-categories/**`, `src/app/api/cron/**` (day-close-reminder job)

## Tasks

### P07-T01 Expenses
Schemas `rsl_expense_categories`, `rsl_expenses`. `ensureDefaultExpenseCategories()`. Create/cancel expenses (cashier limit
setting). Lists and categories screen.

### P07-T02 Day closing
`getDayCashSummary()` (cash in/out by source + non-cash totals), `closeDay`, `reopenDay`, closing screen, history, variance
note rule, "yesterday not closed" banner, cron job `day-close-reminder` (secured by `CRON_SECRET`, `GET` handler) + Vercel Cron entry in `vercel.json`
([10 §6](../../spec/10-deployment-and-environments.md#6-scheduled-jobs-apicronjob)).

## Acceptance criteria
- [ ] Expected cash = opening + cash sales + cash receipts − cash refunds − cash supplier payments − cash expenses (integration test with all sources).
- [ ] After closing, posting or cancelling any document dated that day fails with `PERIOD_LOCKED`. After reopening it succeeds. Reopen is audited.
- [ ] E2E journey 7 passes.

## Docs to update
modules/cash-and-expenses, 10-deployment (cron), 04-database, 07 registry, STATUS, change records, CHANGELOG.

## Handoff notes
_(fill at end)_
