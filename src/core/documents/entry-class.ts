// Visibility class of new documents (spec 11 §3). Client-safe.
import type { EntryView } from "@/core/auth/types";
import type { EntryVisibility } from "@/core/db/columns";
import { AppError } from "@/core/errors/app-error";

/** The class a new document gets from the request's view; the consolidated view is read-only (`FORBIDDEN`). */
export function entryClassFor(ctx: { entryView: EntryView }): EntryVisibility {
  if (ctx.entryView === "consolidated") {
    throw new AppError(
      "FORBIDDEN",
      "The consolidated view is read-only. Switch to the authorized or internal view to make changes.",
    );
  }
  return ctx.entryView;
}
