// Item naming and alias normalization (spec modules/catalog §2.3, §2.6). Pure and client-safe.
import { D } from "@/core/money";

const UNIT_SPELLINGS: Record<string, string> = {
  l: "l",
  lt: "l",
  lts: "l",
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
  grm: "g",
  grms: "g",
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
  nos: "pcs",
};

const UNITS = new Set(Object.values(UNIT_SPELLINGS));

/** Lowercase words with unified units and without punctuation. */
function words(text: string): string[] {
  return (
    text
      .normalize("NFKC")
      .toLowerCase()
      // "Ltr's" → "ltrs", and dotted abbreviations "K.G.", "M.L." → "kg", "ml".
      .replace(/['’]/g, "")
      .replace(/(?<!\p{L})(\p{L})\.(?=\p{L}(?!\p{L}))/gu, "$1")
      // ".5" → "0.5", "1.50" → "1.5", "1.0" → "1"
      .replace(/(^|[\s(-])\.(?=\d)/g, "$10.")
      .replace(/\d+\.\d+/g, (number) => number.replace(/\.?0+$/, ""))
      // Keep dots inside numbers ("1.5") and slashes of fractions ("1/2"), drop other punctuation.
      .replace(/(\d)\.(\d)/g, "$1§$2")
      .replace(/(\d)\/(?=\d)/g, "$1¶")
      .replace(/[^\p{L}\p{N}§¶]+/gu, " ")
      .replace(/§/g, ".")
      .replace(/¶/g, "/")
      // "1lit" → "1 lit", "500ml" → "500 ml"
      .replace(/(\d)(\p{L})/gu, "$1 $2")
      .split(/\s+/)
      .filter(Boolean)
      .map((word) => UNIT_SPELLINGS[word] ?? word)
  );
}

/**
 * Canonical form used to compare item text: lowercase, units unified ("1-Liter", "1Lit", "1 Ltr" → "1 l"),
 * punctuation removed, decimals kept, and the organization's noise words (or phrases) dropped.
 */
export function normalizeAlias(text: string, noiseWords: readonly string[] = []): string {
  let padded = ` ${words(text).join(" ")} `;
  for (const noise of noiseWords) {
    const phrase = words(noise).join(" ");
    if (!phrase) continue;
    while (padded.includes(` ${phrase} `)) padded = padded.replace(` ${phrase} `, " ");
  }
  return padded.trim();
}

export type SearchTerm = { text: string; kind: "word" | "number" | "pack" };

/** Terms of a normalized query. A number followed by its unit ("1 l") stays one pack-size term. */
export function searchTerms(normalized: string): SearchTerm[] {
  const tokens = normalized.split(" ").filter(Boolean);
  const terms: SearchTerm[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    const isNumber = /^\d+([./]\d+)*$/.test(token);
    const unit = tokens[i + 1];
    if (isNumber && unit && UNITS.has(unit)) {
      terms.push({ text: `${token} ${unit}`, kind: "pack" });
      i++;
    } else {
      terms.push({ text: token, kind: isNumber ? "number" : "word" });
    }
  }
  return terms;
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
