import { describe, expect, it } from "vitest";
import { formatDocumentNumber, invoiceNumberFormatError } from "../format";

const base = { storePrefix: "PH", fiscalYear: "2026-27", seq: 42 };

describe("formatDocumentNumber", () => {
  it("uses the general format for every kind but sales", () => {
    expect(formatDocumentNumber("purchase_bill", base)).toBe("PH/PB/26-27/00042");
    expect(formatDocumentNumber("daily_summary", base)).toBe("PH/DS/26-27/00042");
    expect(formatDocumentNumber("sale_return", { ...base, docPrefix: "CRN", padLength: 3 })).toBe("PH/CRN/26-27/042");
    expect(formatDocumentNumber("expense", { ...base, fiscalYear: "2099-00", seq: 123456 })).toBe(
      "PH/EXP/99-00/123456",
    );
  });

  it("uses the invoice format for sales", () => {
    expect(formatDocumentNumber("sale", base)).toBe("PH2627-00042");
    expect(formatDocumentNumber("sale", { ...base, saleFormat: "{prefix}/{fy}/{seq}" })).toBe("PH/26-27/00042");
    expect(formatDocumentNumber("sale", { ...base, saleFormat: "{fy2}{seq3}" })).toBe("2627042");
    expect(formatDocumentNumber("sale", { ...base, saleFormat: "{seq1}-{fy}", padLength: 8 })).toBe("42-26-27");
  });

  it("rejects unusable invoice formats", () => {
    expect(invoiceNumberFormatError("{prefix}{fy2}-{seq5}")).toBeNull();
    expect(invoiceNumberFormatError("{prefix}{yy}{seq}")).toMatch(/Use only/);
    expect(invoiceNumberFormatError("{prefix}{fy2}{seq")).toMatch(/Use only/);
    expect(invoiceNumberFormatError("{prefix}{fy2}")).toMatch(/seq/);
    expect(invoiceNumberFormatError("{prefix}{seq5}")).toMatch(/fy/);
    expect(() => formatDocumentNumber("sale", { ...base, saleFormat: "{prefix}" })).toThrow(
      expect.objectContaining({ code: "VALIDATION" }),
    );
  });
});
