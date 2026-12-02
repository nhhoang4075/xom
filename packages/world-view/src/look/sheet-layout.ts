export const SHEET_COLUMNS = 6;
export const SHEET_ROWS = 13;
export const FRAME_WIDTH = 32;
export const FRAME_HEIGHT = 64;
export const SHEET_WIDTH = SHEET_COLUMNS * FRAME_WIDTH;
export const SHEET_HEIGHT = SHEET_ROWS * FRAME_HEIGHT;
export const SOURCE_SHEET_WIDTH = SHEET_WIDTH / 2;
export const SOURCE_SHEET_HEIGHT = SHEET_HEIGHT / 2;

export function frameIndex(row: number, column: number): number {
  return row * SHEET_COLUMNS + column;
}
