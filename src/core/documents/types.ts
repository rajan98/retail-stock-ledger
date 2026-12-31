// Document kinds shared by numbering, stock movements and party ledger entries (spec 02 §3). Client-safe.

export const DOC_TYPES = [
  "opening_stock",
  "stock_adjustment",
  "stock_count",
  "opening_balance",
  "purchase_bill",
  "purchase_return",
  "supplier_payment",
  "supplier_credit_note",
  "supplier_deposit",
  "sale",
  "daily_summary",
  "sale_return",
  "customer_receipt",
  "expense",
] as const;
export type DocType = (typeof DOC_TYPES)[number];

/** Default number prefix of each kind. */
export const DOC_PREFIXES: Record<DocType, string> = {
  opening_stock: "OS",
  stock_adjustment: "ADJ",
  stock_count: "SC",
  opening_balance: "OB",
  purchase_bill: "PB",
  purchase_return: "PR",
  supplier_payment: "SP",
  supplier_credit_note: "SCN",
  supplier_deposit: "SD",
  sale: "INV",
  daily_summary: "DS",
  sale_return: "CN",
  customer_receipt: "RC",
  expense: "EXP",
};

export const DOC_TYPE_LABELS: Record<DocType, string> = {
  opening_stock: "Opening stock",
  stock_adjustment: "Stock adjustment",
  stock_count: "Stock count",
  opening_balance: "Opening balance",
  purchase_bill: "Purchase bill",
  purchase_return: "Purchase return",
  supplier_payment: "Supplier payment",
  supplier_credit_note: "Supplier credit note",
  supplier_deposit: "Supplier deposit",
  sale: "Sale",
  daily_summary: "Daily summary",
  sale_return: "Sales return",
  customer_receipt: "Customer receipt",
  expense: "Expense",
};
