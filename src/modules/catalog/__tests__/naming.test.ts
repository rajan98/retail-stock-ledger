import { describe, expect, it } from "vitest";
import { buildItemDisplayName, itemSearchText, normalizeAlias, searchTerms } from "../naming";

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
    ["Fevicol DDl 1 Kg", "fevicol ddl 1 kg"],
    ["UC Exterior Emulsion Dark Shade / Signal Red Plus 4-Lit", "uc exterior emulsion dark shade signal red plus 4 l"],
    ["Cement 5 K.G.", "cement 5 kg"],
    ["Thinner 500 M.L", "thinner 500 ml"],
    ["Primer 1.0 L.T.R", "primer 1 l"],
    ["Stainer .5 Ltr's", "stainer 0.5 l"],
    ["Putty 1.50 Kgs", "putty 1.5 kg"],
    ["Sealer 20 Lts", "sealer 20 l"],
    ["Elbow 1/2 Inch", "elbow 1/2 inch"],
    ["Fevikwik 200 Grm - 12 Nos", "fevikwik 200 g 12 pcs"],
    ["Wall.Care", "wall care"],
    ["   ", ""],
  ])("%s → %s", (input, expected) => {
    expect(normalizeAlias(input)).toBe(expected);
  });

  it("drops noise words and phrases", () => {
    expect(normalizeAlias("Fevicol NF Heatx 1L", ["NF"])).toBe("fevicol heatx 1 l");
    expect(normalizeAlias("UC Ready Mix Primer N.F.", ["ready mix", "nf", " "])).toBe("uc primer");
    expect(normalizeAlias("Mixer Grinder", ["mix"])).toBe("mixer grinder");
  });
});

describe("searchTerms", () => {
  it("keeps a number with its unit as one pack size", () => {
    expect(searchTerms(normalizeAlias("Fevicol heatx 1L 12"))).toEqual([
      { text: "fevicol", kind: "word" },
      { text: "heatx", kind: "word" },
      { text: "1 l", kind: "pack" },
      { text: "12", kind: "number" },
    ]);
    expect(searchTerms("")).toEqual([]);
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
