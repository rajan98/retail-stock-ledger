/** Matches the stock movement rows of a document (inventory `listDocumentMovements`). */
export type LedgerEffectRow = {
  id: string;
  itemName: string;
  baseUnitCode: string;
  qtyIn: string;
  qtyOut: string;
  /** Null when the viewer may not see costs. */
  unitCost: string | null;
  value: string | null;
  balanceQtyAfter: string | null;
};

/** What a posted document changed. Party ledger effects join this in P04. */
export function LedgerEffectsTab(props: { movements: LedgerEffectRow[] }) {
  void props;
  return null;
}
