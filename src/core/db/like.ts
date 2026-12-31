import "server-only";

/** `ILIKE` pattern that finds `search` literally anywhere in a value (`%`, `_` and `\` are escaped). */
export function containsPattern(search: string): string {
  return `%${search.replace(/[\\%_]/g, "\\$&")}%`;
}
