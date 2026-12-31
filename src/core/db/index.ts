// Server-only entry point. Module schema.ts files must import from "@/core/db/columns" and
// "@/core/db/rsl-schema" instead, because drizzle-kit cannot load "server-only".
import "server-only";

export { getDb, type Db } from "./client";
export {
  DOC_STATUSES,
  ENTRY_VISIBILITIES,
  bizDate,
  docColumns,
  entryVisibility,
  entryVisibilityCheck,
  enumCheck,
  enumText,
  factor,
  id,
  money,
  pct,
  qty,
  rate,
  stdColumns,
  ts,
  versionColumn,
  type DocStatus,
  type EntryVisibility,
} from "./columns";
export { withTransaction, type Tx } from "./tx";
