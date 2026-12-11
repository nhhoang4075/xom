export const MAX_BOARD_PAGES_PER_SPACE = 30;
export const BOARD_PAGE_NAME_MAX = 60;
export const BOARD_PAGE_COPY_SUFFIX = " (bản sao)";

export function normalizeBoardPageName(name: string): string | null {
  const trimmed = name.trim();
  return trimmed.length >= 1 && trimmed.length <= BOARD_PAGE_NAME_MAX ? trimmed : null;
}

export function canAddBoardPage(currentCount: number): boolean {
  return currentCount < MAX_BOARD_PAGES_PER_SPACE;
}

export function duplicateBoardPageName(name: string): string {
  const room = BOARD_PAGE_NAME_MAX - BOARD_PAGE_COPY_SUFFIX.length;
  return `${name.slice(0, room).trimEnd()}${BOARD_PAGE_COPY_SUFFIX}`;
}

export function defaultBoardPageName(position: number): string {
  return `Trang ${position}`;
}
