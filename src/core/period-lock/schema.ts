// Day closings: a closed day is locked for posting and cancelling (spec 02 §8). The workflow arrives in P07.
import { integer, text, unique, uuid } from "drizzle-orm/pg-core";
import { bizDate, enumCheck, enumText, id, money, stdColumns, ts } from "@/core/db/columns";
import { rsl } from "@/core/db/rsl-schema";
import { organizations, stores } from "@/core/tenancy/schema";

export const DAY_CLOSING_STATUSES = ["open", "closed"] as const;

export const dayClosings = rsl.table(
  "rsl_day_closings",
  {
    id: id(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id),
    businessDate: bizDate("business_date").notNull(),
    status: enumText("status", DAY_CLOSING_STATUSES).notNull().default("open"),
    openingCash: money("opening_cash"),
    cashSales: money("cash_sales"),
    cashReceipts: money("cash_receipts"),
    cashRefunds: money("cash_refunds"),
    cashSupplierPayments: money("cash_supplier_payments"),
    cashExpenses: money("cash_expenses"),
    expectedCash: money("expected_cash"),
    countedCash: money("counted_cash"),
    variance: money("variance"),
    upiTotal: money("upi_total"),
    cardTotal: money("card_total"),
    bankTotal: money("bank_total"),
    chequeTotal: money("cheque_total"),
    creditSalesTotal: money("credit_sales_total"),
    billCount: integer("bill_count"),
    notes: text("notes"),
    closedBy: uuid("closed_by"),
    closedAt: ts("closed_at"),
    reopenedBy: uuid("reopened_by"),
    reopenedAt: ts("reopened_at"),
    reopenReason: text("reopen_reason"),
    ...stdColumns(),
  },
  (t) => [
    unique("rsl_uq_day_closings_store_date").on(t.storeId, t.businessDate),
    enumCheck("rsl_ck_day_closings_status", t.status, DAY_CLOSING_STATUSES),
  ],
);
