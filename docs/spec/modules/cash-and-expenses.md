# Module: Cash and expenses

**Folder:** `src/modules/cash` · **Phase:** 07 · **Level:** store

## 1. Purpose
Record shop expenses and close each business day by reconciling expected cash with the counted cash. A closed day
locks its documents.

## 2. Business rules
1. **Expense categories** (org-level, created lazily by `ensureDefaultExpenseCategories(ctx)` the first time an org opens
   expenses): Rent, Electricity, Salary/Wages, Transport/Freight,
   Loading/Unloading, Tea/Refreshments, Repairs/Maintenance, Stationery, Bank charges, Miscellaneous. Users can add more.
2. **Expense:** date, category, amount, mode (`cash | upi | bank_transfer | card | cheque`), paid to, reference, notes,
   optional receipt photo (`media.attachments`). Cashiers are limited to `expense.cashier_max_amount`. Expenses can be
   cancelled (not edited) once the day is closed.
3. **Day closing** for (store, business date):
   - [Restricted days](../11-restricted-access-and-store-profiles.md#3-posting-and-downstream-isolation) require
     owner reconciliation in addition to `day.close` or `day.reopen`. Never calculate the drawer from a filtered list.
   - `opening_cash` = the previous closing's `counted_cash` (editable by owner/admin, with an audit entry).
   - `expected_cash = opening_cash + cash sales payments + cash receipts − cash refunds − cash supplier payments − cash expenses`
     computed by `getDayCashSummary(ctx, date)`.
   - Also shows non-cash totals by mode (UPI, card, bank, cheque) and credit sales for that day.
   - The user enters `counted_cash` → `variance = counted − expected`. A variance outside ±₹100 needs a note.
   - Close → `status='closed'` → `assertDateOpen` blocks posting or cancelling documents dated that day.
   - **Reopen** (`day.reopen`) with a reason → `status='open'` (audited). The closing must be repeated.
   - If `day_closing.lock_on_close=false`, closing is informational only (no lock).
4. A banner and the cron job flag days left unclosed.

## 3. Tables
`rsl_expense_categories`, `rsl_expenses`, `rsl_day_closings` (table created in Phase 03).

## 4. Screens and routes
| Route | Screen |
|---|---|
| `expenses`, `expenses/new`, `expenses/[id]` | Expenses |
| `cash/day-closing` | Today's closing (summary, count entry, close) |
| `cash/day-closing/history`, `cash/day-closing/[date]` | Past closings, reopen |
| `/app/[org]/settings/expense-categories` | Categories |

## 5. Public API
`createExpense`, `cancelExpense`, `getDayCashSummary`, `closeDay`, `reopenDay`, `listDayClosings`.

## 6. Permissions
`expense.write`, `day.close`, `day.reopen`, `report.view`.

## 7. Code map
| Concern | File |
|---|---|
| Tables | `src/modules/cash/schema.ts` (+ `rsl_day_closings` in `src/core/period-lock/schema.ts`) |
| Services | `src/modules/cash/service.ts` |
| Cash summary query | `src/modules/cash/queries.ts#getDayCashSummary` |
| Routes | `src/app/(tenant)/app/[orgSlug]/[storeCode]/expenses/**`, `…/cash/**` |
