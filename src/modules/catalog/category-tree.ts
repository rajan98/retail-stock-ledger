// Category tree rules (spec modules/catalog). Pure and client-safe: used by the service and the category form.

/** Levels allowed in the category tree; a top-level category is level 1. */
export const MAX_CATEGORY_DEPTH = 5;

export type CategoryNode = { id: string; parentId: string | null };

/** Levels in the subtree of `id`, 1 for a leaf. */
function subtreeHeight(nodes: readonly CategoryNode[], id: string, seen = new Set<string>()): number {
  seen.add(id);
  let height = 1;
  for (const child of nodes) {
    if (child.parentId === id && !seen.has(child.id)) {
      height = Math.max(height, 1 + subtreeHeight(nodes, child.id, seen));
    }
  }
  return height;
}

/** Why `parentId` cannot be the parent of `categoryId` (null for a new category), or null if it can. */
export function parentProblem(
  nodes: readonly CategoryNode[],
  categoryId: string | null,
  parentId: string,
): "cycle" | "depth" | null {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const seen = new Set<string>();
  // Walk from the new parent up to the top.
  for (let id: string | null = parentId; id && !seen.has(id); id = byId.get(id)?.parentId ?? null) {
    if (id === categoryId) return "cycle";
    seen.add(id);
  }
  const height = categoryId ? subtreeHeight(nodes, categoryId) : 1;
  return seen.size + height > MAX_CATEGORY_DEPTH ? "depth" : null;
}
