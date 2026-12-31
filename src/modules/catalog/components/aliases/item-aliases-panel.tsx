import "server-only";
import { Badge } from "@/components/ui/badge";
import type { RequestContext } from "@/core/context";
import { listItemAliases } from "../../queries/aliases";
import type { AliasSource } from "../../types";
import { AddAliasForm } from "./add-alias-form";
import { RemoveAliasButton } from "./remove-alias-button";

const SOURCE_LABELS: Record<AliasSource, string> = {
  manual: "Added by hand",
  purchase: "From a purchase",
  import: "Imported",
};

/** "Aliases" tab of the item page: the supplier and search names of one item. */
export async function ItemAliasesPanel({ context, itemId }: { context: RequestContext; itemId: string }) {
  const aliases = await listItemAliases(context, itemId);
  // UI only: the actions check the permission and the organization status again.
  const canWrite =
    context.permissions.has("catalog.write") &&
    (context.orgStatus !== "suspended" || context.platformRole === "super_admin");

  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Other names of this item, such as how a supplier writes it on bills. Search finds the item by any of them.
      </p>
      {canWrite ? <AddAliasForm orgSlug={context.orgSlug} itemId={itemId} /> : null}
      {aliases.length === 0 ? (
        <p className="text-sm text-muted-foreground">No aliases yet.</p>
      ) : (
        <ul aria-label="Aliases" className="divide-y rounded-lg border">
          {aliases.map((alias) => (
            <li key={alias.id} className="flex items-center gap-2 px-3 py-2">
              <span className="min-w-0 flex-1 break-words">{alias.alias}</span>
              {alias.supplierId ? <Badge variant="outline">Supplier name</Badge> : null}
              <Badge variant="secondary">{SOURCE_LABELS[alias.source]}</Badge>
              {canWrite ? (
                <RemoveAliasButton orgSlug={context.orgSlug} itemId={itemId} id={alias.id} alias={alias.alias} />
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
