// Item naming and alias normalization (spec modules/catalog §2.3, §2.6). Pure and client-safe.
import { D } from "@/core/money";

const UNIT_SPELLINGS: Record<string, string> = {
  l: "l",
  lt: "l",
  ltr: "l",
  ltrs: "l",
  lit: "l",
  litr: "l",
  liter: "l",
  liters: "l",
  litre: "l",
  litres: "l",
  ml: "ml",
  mls: "ml",
  kg: "kg",
  kgs: "kg",
  kilo: "kg",
  kilos: "kg",
  g: "g",
  gm: "g",
  gms: "g",
  gram: "g",
  grams: "g",
  mtr: "m",
  mtrs: "m",
  meter: "m",
  meters: "m",
  metre: "m",
  metres: "m",
  pc: "pcs",
  pcs: "pcs",
  ps: "pcs",
  piece: "pcs",
  pieces: "pcs",
};

/**
 * Canonical form used to compare item text: lowercase, units unified ("1-Liter", "1Lit", "1 Ltr" → "1 l"),
 * punctuation removed, decimals kept, and the organization's noise words dropped.
 */
export function normalizeAlias(text: string, noiseWords: readonly string[] = []): string {
  const noise = new Set(noiseWords.map((w) => w.trim().toLowerCase()).filter(Boolean));
  return (
    text
      .normalize("NFKC")
      .toLowerCase()
      // Keep dots only inside numbers ("1.5"), drop other punctuation.
      .replace(/(\d)\.(\d)/g, "$1§$2")
      .replace(/[^\p{L}\p{N}§]+/gu, " ")
      .replace(/§/g, ".")
      // "1lit" → "1 lit", "500ml" → "500 ml"
      .replace(/(\d)(\p{L})/gu, "$1 $2")
      .split(/\s+/)
      .filter(Boolean)
      .map((word) => UNIT_SPELLINGS[word] ?? word)
      .filter((word) => !noise.has(word))
      .join(" ")
  );
}

export type ItemNameParts = {
  brand?: string | null;
  /** Item group, or the product name when there is no group. */
  group?: string | null;
  name?: string | null;
  shade?: string | null;
  packSize?: string | null;
  packUnit?: string | null;
};

const clean = (value: string | null | undefined) => value?.trim().replace(/\s+/g, " ") ?? "";

/** The canonical display name, e.g. "Fevicol Marine NF 2 KG". The brand is not repeated if the group has it. */
export function buildItemDisplayName({ brand, group, name, shade, packSize, packUnit }: ItemNameParts): string {
  const product = clean(group) || clean(name);
  const brandName = clean(brand);
  const startsWithBrand = brandName && product.toLowerCase().startsWith(brandName.toLowerCase());
  const size = clean(packSize);
  const pack =
    size && /^\d+(\.\d+)?$/.test(size) ? [D(size).toString(), clean(packUnit)].filter(Boolean).join(" ") : "";
  return [startsWithBrand ? "" : brandName, product, clean(shade), pack].filter(Boolean).join(" ");
}

/** Text indexed for fuzzy search: the normalized name, brand and shade. */
export function itemSearchText(
  item: { name: string; shade?: string | null; brandName?: string | null; sku?: string | null },
  noiseWords: readonly string[] = [],
): string {
  const brand = clean(item.brandName);
  const parts = [item.name, brand && item.name.toLowerCase().includes(brand.toLowerCase()) ? "" : brand];
  if (item.shade && !item.name.toLowerCase().includes(item.shade.toLowerCase())) parts.push(item.shade);
  return normalizeAlias(parts.filter(Boolean).join(" "), noiseWords);
}
