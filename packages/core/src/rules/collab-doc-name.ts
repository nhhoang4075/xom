const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const BOARD_DOC_NAME = new RegExp(`^space/(${UUID})/board/(${UUID})$`);

export function boardDocName(spaceId: string, boardPageId: string): string {
  return `space/${spaceId}/board/${boardPageId}`;
}

export function parseBoardDocName(name: string): { spaceId: string; boardPageId: string } | null {
  const [, spaceId, boardPageId] = BOARD_DOC_NAME.exec(name) ?? [];
  return spaceId && boardPageId ? { spaceId, boardPageId } : null;
}
