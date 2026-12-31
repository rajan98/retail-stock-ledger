// Placeholders of `sales.invoice_number_format`. Client-safe; imports nothing, so the settings registry can use it.
export const INVOICE_PLACEHOLDER = /\{([^{}]*)\}/g;
/** `{seq}` or `{seq1}` … `{seq9}`; the capture is the padded length. */
export const SEQUENCE_PLACEHOLDER = /^seq([1-9])?$/;

/** Why an invoice number format cannot be used, or null when it is valid. */
export function invoiceNumberFormatError(format: string): string | null {
  const names = [...format.matchAll(INVOICE_PLACEHOLDER)].map((match) => match[1]!);
  const unknown = names.some((name) => !["prefix", "fy", "fy2"].includes(name) && !SEQUENCE_PLACEHOLDER.test(name));
  if (unknown || /[{}]/.test(format.replace(INVOICE_PLACEHOLDER, ""))) {
    return "Use only {prefix}, {fy}, {fy2}, {seq} or {seq5} in the invoice number format.";
  }
  if (!names.some((name) => SEQUENCE_PLACEHOLDER.test(name))) {
    return "The invoice number format needs {seq} or {seq5}.";
  }
  // The sequence restarts every year, so numbers repeat without the year.
  if (!names.some((name) => name === "fy" || name === "fy2")) return "The invoice number format needs {fy} or {fy2}.";
  return null;
}
