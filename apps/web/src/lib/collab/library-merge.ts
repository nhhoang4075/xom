import type { LibraryItem } from "@xom/protocol";

export function mergeLibraryItems(
  server: readonly LibraryItem[],
  local: readonly LibraryItem[],
): LibraryItem[] {
  const localById = new Map(local.map((item) => [item.id, item]));
  const merged = server.map((item) => localById.get(item.id) ?? item);
  const known = new Set(server.map((item) => item.id));
  return [...merged, ...local.filter((item) => !known.has(item.id))];
}
