import "server-only";
import { and, eq } from "drizzle-orm";
import { fiscalYearOf } from "@/core/dates";
import type { Tx } from "@/core/db";
import { scopeOrg, scopeStore } from "@/core/db/scope";
import { DOC_PREFIXES, type DocType } from "@/core/documents/types";
import { AppError } from "@/core/errors";
import { getSetting } from "@/core/settings/service";
import { stores } from "@/core/tenancy/schema";
import { formatDocumentNumber, GST_NUMBER_MAX_LENGTH } from "./format";
import { documentSequences } from "./schema";

/**
 * Takes the next number of (store, kind, fiscal year of `businessDate`). Call it inside the posting transaction: the
 * counter row stays locked until commit, and a rollback returns the number, so posted numbers have no gaps.
 */
export async function nextDocumentNumber(
  tx: Tx,
  ctx: { orgId: string; storeId: string | null },
  docType: DocType,
  businessDate: string,
): Promise<string> {
  const { orgId, storeId } = ctx;
  if (!storeId) throw new AppError("INTERNAL", "nextDocumentNumber() needs a store context");
  const [store] = await tx
    .select({ docPrefix: stores.docPrefix, gstRegistrationType: stores.gstRegistrationType })
    .from(stores)
    .where(and(scopeOrg(stores, ctx), eq(stores.id, storeId)));
  if (!store) throw new AppError("NOT_FOUND", "Store not found.");

  const fiscalYear = fiscalYearOf(businessDate);
  await tx
    .insert(documentSequences)
    .values({ orgId, storeId, docType, fiscalYear, prefix: DOC_PREFIXES[docType] })
    .onConflictDoNothing({
      target: [documentSequences.storeId, documentSequences.docType, documentSequences.fiscalYear],
    });
  const where = and(
    scopeStore(documentSequences, ctx),
    eq(documentSequences.docType, docType),
    eq(documentSequences.fiscalYear, fiscalYear),
  );
  const [sequence] = await tx.select().from(documentSequences).where(where).for("update");
  if (!sequence) throw new AppError("INTERNAL", "Document sequence row is missing");

  const number = formatDocumentNumber(docType, {
    storePrefix: store.docPrefix,
    docPrefix: sequence.prefix,
    fiscalYear,
    seq: sequence.nextValue,
    padLength: sequence.padLength,
    saleFormat:
      docType === "sale" ? await getSetting({ db: tx, orgId, storeId }, "sales.invoice_number_format") : undefined,
  });
  // Unregistered stores issue no GST document.
  if (docType === "sale" && store.gstRegistrationType !== "unregistered" && number.length > GST_NUMBER_MAX_LENGTH) {
    throw new AppError(
      "VALIDATION",
      `Invoice number ${number} is longer than ${GST_NUMBER_MAX_LENGTH} characters, the GST limit. ` +
        "Shorten the invoice number format or the store's document prefix.",
    );
  }

  await tx
    .update(documentSequences)
    .set({ nextValue: sequence.nextValue + 1 })
    .where(where);
  return number;
}
