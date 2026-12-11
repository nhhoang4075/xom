import type { CollabDoc } from "@xom/protocol";

export function boardForItem(
  docs: readonly CollabDoc[],
  templateObjectKey: string | undefined,
): string | null {
  if (!templateObjectKey) return null;
  return docs.find((doc) => doc.templateObjectKey === templateObjectKey)?.spaceItemId ?? null;
}

export function boardZoneId(docs: readonly CollabDoc[], spaceItemId: string): string | null {
  return docs.find((doc) => doc.spaceItemId === spaceItemId)?.zoneId ?? null;
}
