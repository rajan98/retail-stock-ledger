// Document numbering (spec 02 §7). Server-only; client code imports "@/core/numbering/format".
import "server-only";

export {
  DEFAULT_PAD_LENGTH,
  formatDocumentNumber,
  GST_NUMBER_MAX_LENGTH,
  invoiceNumberFormatError,
  type DocumentNumberParts,
} from "./format";
export { nextDocumentNumber } from "./next-number";
