// Display helpers of the item screens. Client-safe.
import { D, formatQty } from "@/core/money";

/** A stored decimal as input text without trailing zeros: "120.000000" → "120". */
export const decimalText = (value: string | null | undefined) => (value ? D(value).toFixed() : "");

/** "4 LTR", or "—" without a pack size. */
export const packSizeText = (packSize: string | null, packUnitCode: string | null) =>
  packSize ? formatQty(packSize, packUnitCode ?? undefined) : "—";

/** "1 BOX = 12 PCS". */
export const conversionText = (conversion: { unitCode: string; factorToBase: string }, baseUnitCode: string) =>
  `1 ${conversion.unitCode} = ${D(conversion.factorToBase).toFixed()} ${baseUnitCode}`;
