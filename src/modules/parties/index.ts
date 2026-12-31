// Public API of the parties module. Server code only: client components inside this module import
// ./supplier-actions, ./customer-actions, ./opening-balance-actions, ./validators and ./types directly.
export * from "./types";
export * from "./validators";

export {
  partyKey,
  postPartyLedger,
  requireLedgerParties,
  reversePartyLedgerForDocument,
  type PartyLedgerContext,
  type PartyLedgerEntry,
  type PartyLedgerEntryInput,
  type PartyLedgerOptions,
} from "./ledger";
export {
  allocateSettlement,
  getSourceAllocated,
  hasActiveSettlements,
  listOpenTargets,
  lockSettlementSource,
  paymentStatusFor,
  SETTLEMENT_TARGETS,
  voidSettlementsForSource,
  type AllocateSettlementInput,
  type SettlementAllocation,
  type SettlementResult,
} from "./settlements";
export * from "./service/customers";
export * from "./service/suppliers";
export * from "./service/opening-balances";

export {
  CUSTOMER_SORT_IDS,
  getCustomer,
  listCustomers,
  searchCustomers,
  type Customer,
  type CustomerListParams,
} from "./queries/customers";
export { listOpeningBalances, type OpeningBalanceRow } from "./queries/opening-balances";
export {
  getSupplier,
  listSuppliers,
  searchSuppliers,
  SUPPLIER_SORT_IDS,
  type Supplier,
  type SupplierListParams,
} from "./queries/suppliers";

export { getPartyBalance, getPartyBalances, type PartyReadScope } from "./queries/balances";
export {
  agingBucketOf,
  getAging,
  getPartyFigures,
  type AgingAmounts,
  type AgingParams,
  type AgingScope,
  type PartyAging,
  type PartyAgingRow,
} from "./queries/aging";
export {
  getPartyStatement,
  STATEMENT_DOCUMENTS,
  type PartyStatement,
  type StatementEntry,
  type StatementParams,
} from "./queries/statements";

export * from "./customer-actions";
export * from "./opening-balance-actions";
export * from "./supplier-actions";

export * from "./components/masters";
export * from "./components/opening";
export * from "./components/party";
