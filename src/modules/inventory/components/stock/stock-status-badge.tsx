import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";
import type { StockStatus } from "../../types";

export const STOCK_STATUS_LABELS: Record<StockStatus, string> = {
  ok: "In stock",
  low: "Low",
  out: "Out",
  negative: "Negative",
};

const TONES: Record<StockStatus, StatusTone> = { ok: "green", low: "amber", out: "red", negative: "red" };

/** The stock status of an item (spec modules/inventory §2.7). */
export function StockStatusBadge({ status }: { status: StockStatus }) {
  return <StatusBadge status={status} label={STOCK_STATUS_LABELS[status]} tone={TONES[status]} />;
}
