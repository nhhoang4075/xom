const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const BOARD_DOC_NAME = new RegExp(`^space/(${UUID})/board/(${UUID})$`);

export function boardDocName(spaceId: string, spaceItemId: string): string {
  return `space/${spaceId}/board/${spaceItemId}`;
}

export function parseBoardDocName(name: string): { spaceId: string; spaceItemId: string } | null {
  const [, spaceId, spaceItemId] = BOARD_DOC_NAME.exec(name) ?? [];
  return spaceId && spaceItemId ? { spaceId, spaceItemId } : null;
}
