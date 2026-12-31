// Suppliers, customers and the party ledger (spec modules/parties-and-ledger). Client-safe.
import type { DocType } from "@/core/documents/types";

export const PARTY_TYPES = ["supplier", "customer"] as const;
export type PartyType = (typeof PARTY_TYPES)[number];

export const CUSTOMER_TYPES = ["walk_in", "retail", "contractor", "painter", "business"] as const;
export type CustomerType = (typeof CUSTOMER_TYPES)[number];
export const NAMED_CUSTOMER_TYPES = ["retail", "contractor", "painter", "business"] as const;

export const CUSTOMER_TYPE_LABELS: Record<CustomerType, string> = {
  walk_in: "Walk-in",
  retail: "Retail",
  contractor: "Contractor",
  painter: "Painter",
  business: "Business",
};

export const WALK_IN_NAME = "Walk-in Customer";

/** `payable` (supplier) and `receivable` (customer) are open amounts; `advance` is money paid or received early. */
export const OPENING_DIRECTIONS = ["payable", "receivable", "advance"] as const;
export type OpeningDirection = (typeof OPENING_DIRECTIONS)[number];

export const SETTLEMENT_TARGET_TYPES = ["purchase_bill", "sale", "opening_balance"] as const;
export type SettlementTargetType = (typeof SETTLEMENT_TARGET_TYPES)[number];

export const PAYMENT_STATUSES = ["unpaid", "partial", "paid"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_MODES = ["cash", "upi", "bank_transfer", "cheque", "card", "other"] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];
export const PAYMENT_MODE_LABELS: Record<PaymentMode, string> = {
  cash: "Cash",
  upi: "UPI",
  bank_transfer: "Bank transfer",
  cheque: "Cheque",
  card: "Card",
  other: "Other",
};

export const AGING_BUCKETS = ["0-30", "31-60", "61-90", "90+"] as const;
export type AgingBucket = (typeof AGING_BUCKETS)[number];

/** An open document a payment or credit can be allocated to. */
export type OpenTarget = {
  docType: SettlementTargetType;
  docId: string;
  /** Document number, or null before numbering. */
  number: string | null;
  date: string;
  dueDate: string | null;
  total: string;
  balanceDue: string;
};

export type PartyRef = { partyType: PartyType; partyId: string };

export type LedgerDocRef = { docType: DocType; docId: string };

export type SupplierOption = { id: string; name: string; phone: string | null; stateCode: string | null };
export type CustomerOption = {
  id: string;
  name: string;
  phone: string | null;
  stateCode: string | null;
  isWalkIn: boolean;
  creditEnabled: boolean;
};
