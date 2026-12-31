// Read-only Details and Pricing tabs for users without catalog.write.
import type { ReactNode } from "react";
import { MoneyText } from "@/components/shared/money-text";
import { formatPct, formatQty, formatRate } from "@/core/money";
import type { CatalogColumn } from "@/core/settings/store-profile";
import type { ItemDetail } from "../../queries/items";
import { packSizeText } from "./format";

function Values({ entries }: { entries: [label: string, value: ReactNode][] }) {
  return (
    <dl className="grid max-w-3xl gap-4 sm:grid-cols-2">
      {entries.map(([label, value]) => (
        <div key={label}>
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd>{value ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ItemSummary({
  item,
  labels,
  brandName,
  categoryPath,
  groupName,
}: {
  item: ItemDetail;
  labels: Record<CatalogColumn, string>;
  brandName: string | null;
  categoryPath: string | null;
  groupName: string | null;
}) {
  return (
    <Values
      entries={[
        [labels.sku, item.sku],
        [labels.brand, brandName],
        ["Category", categoryPath],
        ["Item group", groupName],
        [labels.shade, item.shade],
        [labels.pack_size, packSizeText(item.packSize, item.packUnitCode)],
        [labels.unit, item.baseUnitCode],
        [labels.hsn, item.hsnCode],
        ["GST rate", formatPct(item.gstRate)],
        [labels.mrp, <MoneyText key="mrp" value={item.mrp} />],
        ["Track stock", item.trackStock ? "Yes" : "No"],
        ["Description", item.description],
      ]}
    />
  );
}

export function StorePricingSummary({
  storeItem,
}: {
  storeItem: {
    sellingPrice: string | null;
    priceIncludesTax: boolean;
    minSellingPrice: string | null;
    reorderLevel: string | null;
    reorderQty: string | null;
    rackLocation: string | null;
    isListed: boolean;
  } | null;
}) {
  if (!storeItem) return <p className="text-sm">No price is set for this store.</p>;
  const rate = (value: string | null) => (value ? formatRate(value) : null);
  const qty = (value: string | null) => (value ? formatQty(value) : null);
  return (
    <Values
      entries={[
        ["Selling price", rate(storeItem.sellingPrice)],
        ["Price includes GST", storeItem.priceIncludesTax ? "Yes" : "No"],
        ["Minimum selling price", rate(storeItem.minSellingPrice)],
        ["Reorder level", qty(storeItem.reorderLevel)],
        ["Reorder quantity", qty(storeItem.reorderQty)],
        ["Rack location", storeItem.rackLocation],
        ["Sold in this store", storeItem.isListed ? "Yes" : "No"],
      ]}
    />
  );
}
