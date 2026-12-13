export const GRID_PAGE_SIZE = 9;
export const SPOTLIGHT_HINT_FROM = 10;
export const SPOTLIGHT_SIDE_TILES = 4;

export function gridColumns(count: number): number {
  if (count <= 1) return 1;
  if (count <= 4) return 2;
  return 3;
}

export function gridRows(count: number, columns: number): number {
  return Math.max(1, Math.ceil(count / columns));
}

export function pageCount(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}

export function pageOf<T>(items: readonly T[], page: number, pageSize: number): T[] {
  const last = pageCount(items.length, pageSize) - 1;
  const start = Math.min(Math.max(page, 0), last) * pageSize;
  return items.slice(start, start + pageSize);
}

export function pinSpeaker<T>(items: readonly T[], isSpeaking: (item: T) => boolean, pageSize: number): T[] {
  const next = [...items];
  const at = next.findIndex(isSpeaking);
  if (at < pageSize) return next;
  const slot = pageSize - 1;
  const [speaker] = next.splice(at, 1);
  next.splice(slot, 0, speaker as T);
  return next;
}

export function spotlightOf<T>(
  items: readonly T[],
  isSpeaking: (item: T) => boolean,
  isSelf: (item: T) => boolean,
  isPinned: (item: T) => boolean = () => false,
): { main: T; others: T[] } | null {
  const pinned = items.find(isPinned);
  if (pinned !== undefined) return { main: pinned, others: items.filter((item) => item !== pinned) };
  const main =
    items.find((item) => isSpeaking(item) && !isSelf(item)) ??
    items.find((item) => !isSelf(item)) ??
    items[0];
  if (main === undefined) return null;
  return { main, others: items.filter((item) => item !== main) };
}

export function shareToShow<T extends { userId: string; screenShareActive: boolean }>(
  participants: readonly T[],
  userId: string | null,
): T | null {
  const sharing = participants.filter((person) => person.screenShareActive);
  return sharing.find((person) => person.userId === userId) ?? sharing[0] ?? null;
}

export function stripTiles<T extends { screenShareActive: boolean }>(
  participants: readonly T[],
  slots: number,
): { shares: T[]; cameras: T[]; hidden: number } {
  const shares = participants.filter((person) => person.screenShareActive).slice(0, slots);
  const cameras = participants.slice(0, Math.max(0, slots - shares.length));
  return { shares, cameras, hidden: participants.length - cameras.length };
}
