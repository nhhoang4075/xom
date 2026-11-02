/**
 * Bố cục spritesheet của một lớp diện mạo (spec/13 mục 3): 6 cột x 13 hàng, khung 16 x 32 nét vẽ.
 * Sheet đã build (`avatars-build/`) phóng x2 nên khung là 32 x 64 (spec/13 mục 8).
 */
import { DIRS } from "@xom/protocol/enums";

/** Kích thước một spritesheet theo pixel, cùng số cột và hàng khung. */
export interface SheetSpec {
  readonly frameW: number;
  readonly frameH: number;
  readonly cols: number;
  readonly rows: number;
}

/** Số cột khung mỗi hàng và số hàng của sheet chuẩn. */
export const SHEET_COLS = 6;
export const SHEET_ROWS = 13;

/** Sheet nguồn (nét 16): 96 x 416. */
export const SOURCE_SHEET: SheetSpec = { frameW: 16, frameH: 32, cols: SHEET_COLS, rows: SHEET_ROWS };
/** Sheet đã build (x2): 192 x 832, là thứ chạy trong trình duyệt. */
export const BUILT_SHEET: SheetSpec = { frameW: 32, frameH: 64, cols: SHEET_COLS, rows: SHEET_ROWS };

/** Chiều rộng và cao của cả sheet theo pixel. */
export const sheetWidth = (s: SheetSpec): number => s.frameW * s.cols;
export const sheetHeight = (s: SheetSpec): number => s.frameH * s.rows;

/** Hàng đầu tiên của từng hoạt ảnh; trong mỗi hoạt ảnh các hướng theo thứ tự `DIRS` (spec/13 mục 3). */
export const ANIM_FIRST_ROW = { idle: 0, walk: 4, sit: 8 } as const;

const LEFT = DIRS.indexOf("left");
const RIGHT = DIRS.indexOf("right");

/**
 * Các cặp hàng `[trái, phải]` của mọi hoạt ảnh có đủ bốn hướng (`idle`, `walk`, `sit`).
 * Lớp `mirrorRight` để trống hàng phải; lúc ghép, hàng trái được lật vào hàng phải.
 */
export const MIRROR_ROW_PAIRS: ReadonlyArray<readonly [left: number, right: number]> = Object.values(
  ANIM_FIRST_ROW,
).map((first) => [first + LEFT, first + RIGHT] as const);
