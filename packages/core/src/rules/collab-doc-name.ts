import type { COLLAB_DOC_KINDS } from "@xom/protocol/enums";

type CollabDocKind = (typeof COLLAB_DOC_KINDS)[number];

export interface CollabDocName {
  spaceId: string;
  kind: CollabDocKind;
  collabDocId: string;
}

export const NOTE_FIELD = "note";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const COLLAB_DOC_NAME = new RegExp(`^space/(${UUID})/(board|note)/(${UUID})$`);

export function boardDocName(spaceId: string, boardPageId: string): string {
  return `space/${spaceId}/board/${boardPageId}`;
}

export function noteDocName(spaceId: string, spaceItemId: string): string {
  return `space/${spaceId}/note/${spaceItemId}`;
}

export function parseCollabDocName(name: string): CollabDocName | null {
  const [, spaceId, kind, collabDocId] = COLLAB_DOC_NAME.exec(name) ?? [];
  if (!spaceId || !collabDocId || (kind !== "board" && kind !== "note")) return null;
  return { spaceId, kind, collabDocId };
}
