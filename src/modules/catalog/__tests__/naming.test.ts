import { describe, expect, it } from "vitest";
import { buildItemDisplayName, itemSearchText, normalizeAlias } from "../naming";

describe("normalizeAlias", () => {
  // Spellings seen in the legacy ledger (spec 01 §2).
  it.each([
    ["Fevicol Heatx NF (1-Liter)", "fevicol heatx nf 1 l"],
    ["Fevocol HeatX NF 1Lit", "fevocol heatx nf 1 l"],
    ["1 Ltr", "1 l"],
    ["(500- ml)", "500 ml"],
    ["Fevicol DDL (1-KG PP)", "fevicol ddl 1 kg pp"],
    ["Araldite Standard 36gm", "araldite standard 36 g"],
    ["Primer 1.5 Litre", "primer 1.5 l"],
    ["Birla Putty 40Kg Bag.", "birla putty 40 kg bag"],
  ])("%s → %s", (input, expected) => {
    expect(normalizeAlias(input)).toBe(expected);
  });

  it("drops noise words", () => {
    expect(normalizeAlias("Fevicol NF Heatx 1L", ["NF"])).toBe("fevicol heatx 1 l");
  });
});

describe("buildItemDisplayName", () => {
  it("joins brand, group, shade and pack without repeating the brand", () => {
    expect(buildItemDisplayName({ brand: "Fevicol", group: "Marine NF", packSize: "2.000", packUnit: "KG" })).toBe(
      "Fevicol Marine NF 2 KG",
    );
    expect(
      buildItemDisplayName({ brand: "Fevicol", name: "Fevicol  SH", shade: "White", packSize: "0.5", packUnit: "KG" }),
    ).toBe("Fevicol SH White 0.5 KG");
  });

  it("indexes brand and shade once", () => {
    expect(itemSearchText({ name: "Marine NF 2 KG", brandName: "Fevicol", shade: null })).toBe(
      "marine nf 2 kg fevicol",
    );
  });
});
