// Document number formats (spec 02 §7). Pure and client-safe, e.g. for a settings preview.
import { DOC_PREFIXES, type DocType } from "@/core/documents/types";
import { AppError } from "@/core/errors/app-error";
import { SETTINGS } from "@/core/settings/registry";
import { INVOICE_PLACEHOLDER, invoiceNumberFormatError, SEQUENCE_PLACEHOLDER } from "./invoice-format";

export { invoiceNumberFormatError };

/** A GST invoice number (and bill of supply number) has at most 16 characters. */
export const GST_NUMBER_MAX_LENGTH = 16;
export const DEFAULT_PAD_LENGTH = 5;

export type DocumentNumberParts = {
  /** The store's document prefix, e.g. `PH`. */
  storePrefix: string;
  /** Prefix of the kind, e.g. `PB`. Default `DOC_PREFIXES[docType]`. Not used for `sale`. */
  docPrefix?: string;
  /** e.g. `2026-27` (`fiscalYearOf`). */
  fiscalYear: string;
  /** Positive integer. */
  seq: number;
  /** Digits of `{seq}`. Default 5. */
  padLength?: number;
  /** `sales.invoice_number_format`; only used for `sale`. Default: the setting's default. */
  saleFormat?: string;
};

/**
 * `sale`: the invoice format (`{fy}` = `26-27`, `{fy2}` = `2627`, `{seqN}` = padded to N digits).
 * Every other kind: `PH/PB/26-27/00042`. Throws `VALIDATION` for an unusable invoice format.
 */
export function formatDocumentNumber(docType: DocType, parts: DocumentNumberParts): string {
  const [start = "", end = ""] = parts.fiscalYear.split("-");
  const fy = `${start.slice(-2)}-${end}`;
  const seq = (length: number) => String(parts.seq).padStart(length, "0");
  const padLength = parts.padLength ?? DEFAULT_PAD_LENGTH;

  if (docType !== "sale") {
    return `${parts.storePrefix}/${parts.docPrefix ?? DOC_PREFIXES[docType]}/${fy}/${seq(padLength)}`;
  }

  const format = parts.saleFormat ?? SETTINGS["sales.invoice_number_format"].default;
  const error = invoiceNumberFormatError(format);
  if (error) throw new AppError("VALIDATION", error);
  return format.replace(INVOICE_PLACEHOLDER, (_, name: string) => {
    if (name === "prefix") return parts.storePrefix;
    if (name === "fy") return fy;
    if (name === "fy2") return fy.replace("-", "");
    const digits = SEQUENCE_PLACEHOLDER.exec(name)![1];
    return seq(digits ? Number(digits) : padLength);
  });
}
