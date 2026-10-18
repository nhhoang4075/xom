/**
 * Bản đồ cho SpaceSim: lưới ô chặn, zone (hình chữ nhật), area khoá, điểm spawn.
 * Dữ liệu thuần (plain object), sinh từ `grid.json` của `maps:build` (spec/12-world.md §4.7).
 * Đa giác zone chưa hỗ trợ (TODO): hiện chỉ hình chữ nhật theo ô.
 */
import type { ZONE_MODES, ZONE_PRIVACIES } from "@xom/protocol/enums";

/** Kích thước một ô (tile) = 32 px thế giới (glossary). */
export const TILE_PX = 32;

/** Chế độ zone: `talk` (cả zone nghe nhau), `quiet` (chỉ chat, không mic), `stage` (chỉ người trên sân khấu nói). Lấy từ `ZONE_MODES` của protocol. */
export type ZoneMode = (typeof ZONE_MODES)[number];
/** Quyền riêng tư zone: `open` (thành viên nào cũng vào) hoặc `private` (chỉ người có trong `zone_access`). */
export type ZonePrivacy = (typeof ZONE_PRIVACIES)[number];

/** Hình chữ nhật theo toạ độ ô (không phải pixel). */
export interface TileRect {
  /** Ô trái trên: cột (x). */
  tx: number;
  /** Ô trái trên: hàng (y). */
  ty: number;
  /** Chiều rộng, số ô. */
  tw: number;
  /** Chiều cao, số ô. */
  th: number;
}

/** Một zone (phòng) trên bản đồ, dạng hình chữ nhật theo ô. */
export interface MapZoneData {
  /** ID zone (UUID) trong xóm. */
  zoneId: string;
  /** Khoá `zone:<key>` trong Tiled. */
  mapKey: string;
  /** Tên zone của xóm này (mỗi xóm đặt tên riêng). */
  name: string;
  /** `open` hoặc `private`. */
  privacy: ZonePrivacy;
  /** Chế độ mặc định: trò chuyện, yên lặng hoặc sân khấu. */
  mode: ZoneMode;
  /** Vùng chiếm trên bản đồ, theo ô. Hai zone không được chồng nhau. */
  rect: TileRect;
}

/** Một khu (Area) mở khoá dần của bản đồ. Khu chưa mở chặn hết ô bên trong và ô cổng. */
export interface MapAreaData {
  /** Khoá khu, ứng với group layer Tiled `area:<key>`. */
  areaKey: string;
  /** Phạm vi khu và ô `gate`: chặn hết khi chưa mở khoá. */
  bounds: TileRect;
  /** Các ô cổng của khu; chặn khi khu chưa mở. */
  gates: readonly TileRect[];
  /** Khu đã mở khoá chưa. Đổi qua {@link SimMap.unlockArea}. */
  unlocked: boolean;
}

/** Dữ liệu bản đồ thuần (plain object) mà SpaceSim nạp. Sinh từ `grid.json` của `maps:build` (spec 12 §4.7). */
export interface MapData {
  /** Khoá bản đồ (template). */
  mapKey: string;
  /** Chiều rộng bản đồ, số ô. */
  width: number;
  /** Chiều cao bản đồ, số ô. */
  height: number;
  /** `height` chuỗi dài `width` ký tự; `#` = ô chặn, ký tự khác = đi được. */
  rows: readonly string[];
  /** Các zone của bản đồ. */
  zones: readonly MapZoneData[];
  /** Các khu mở khoá dần. */
  areas: readonly MapAreaData[];
  /** Điểm spawn (ô). */
  spawns: readonly { tx: number; ty: number }[];
}

/** Bản đồ đã dựng sẵn để tra cứu nhanh (va chạm, zone, khoảng cách). Tạo bằng {@link createMap}; SpaceSim giữ một bản cho mỗi xóm. */
export interface SimMap {
  /** Khoá bản đồ. */
  readonly mapKey: string;
  /** Chiều rộng, số ô. */
  readonly width: number;
  /** Chiều cao, số ô. */
  readonly height: number;
  /** Chiều rộng, pixel thế giới. */
  readonly widthPx: number;
  /** Chiều cao, pixel thế giới. */
  readonly heightPx: number;
  /** Các zone của bản đồ. */
  readonly zones: readonly MapZoneData[];
  /** Các khu và trạng thái mở khoá hiện tại. */
  readonly areas: readonly MapAreaData[];
  /** Điểm spawn (ô) ở sảnh nơi avatar xuất hiện. */
  readonly spawns: readonly { tx: number; ty: number }[];
  /** Ô chặn tĩnh: tường, ngoài biên bản đồ, khu chưa mở. Chưa tính va chạm giữa avatar. */
  isBlockedTile(tx: number, ty: number): boolean;
  /** ID zone chứa ô (`tx`, `ty`); `null` nếu ngoài mọi zone. */
  zoneIdAt(tx: number, ty: number): string | null;
  /** Dữ liệu zone theo ID; `undefined` nếu không có. */
  zone(zoneId: string): MapZoneData | undefined;
  /** Mở khoá khu (world nạp lại va chạm). Trả `false` nếu không có khu đó hoặc đã mở. */
  unlockArea(areaKey: string): boolean;
  /** Khoảng cách (px) từ điểm (`x`, `y`) tới hình chữ nhật của zone; 0 nếu nằm trong; vô cực nếu không có zone. */
  distanceToZonePx(zoneId: string, x: number, y: number): number;
}

const inRect = (r: TileRect, tx: number, ty: number) =>
  tx >= r.tx && tx < r.tx + r.tw && ty >= r.ty && ty < r.ty + r.th;

/** Dựng {@link SimMap} từ {@link MapData}. Ném lỗi nếu `rows` sai kích thước, zone nằm ngoài bản đồ hoặc hai zone chồng nhau. */
export function createMap(data: MapData): SimMap {
  const { width, height } = data;
  if (data.rows.length !== height || data.rows.some((r) => r.length !== width))
    throw new Error(`map ${data.mapKey}: rows must be ${height} strings of ${width} chars`);
  const wall = new Uint8Array(width * height);
  for (let ty = 0; ty < height; ty++)
    for (let tx = 0; tx < width; tx++) if (data.rows[ty]?.[tx] === "#") wall[ty * width + tx] = 1;

  const zoneGrid = new Array<string | null>(width * height).fill(null);
  const zoneById = new Map<string, MapZoneData>();
  for (const z of data.zones) {
    zoneById.set(z.zoneId, z);
    for (let ty = z.rect.ty; ty < z.rect.ty + z.rect.th; ty++)
      for (let tx = z.rect.tx; tx < z.rect.tx + z.rect.tw; tx++) {
        if (tx < 0 || ty < 0 || tx >= width || ty >= height)
          throw new Error(`map ${data.mapKey}: zone ${z.mapKey} is outside the map`);
        if (zoneGrid[ty * width + tx] !== null)
          throw new Error(`map ${data.mapKey}: zone ${z.mapKey} overlaps another zone`);
        zoneGrid[ty * width + tx] = z.zoneId;
      }
  }
  const areas = data.areas.map((a) => ({ ...a }));

  return {
    mapKey: data.mapKey,
    width,
    height,
    widthPx: width * TILE_PX,
    heightPx: height * TILE_PX,
    zones: data.zones,
    areas,
    spawns: data.spawns,
    isBlockedTile(tx, ty) {
      if (tx < 0 || ty < 0 || tx >= width || ty >= height) return true;
      if (wall[ty * width + tx]) return true;
      for (const a of areas)
        if (!a.unlocked && (inRect(a.bounds, tx, ty) || a.gates.some((g) => inRect(g, tx, ty)))) return true;
      return false;
    },
    zoneIdAt(tx, ty) {
      if (tx < 0 || ty < 0 || tx >= width || ty >= height) return null;
      return zoneGrid[ty * width + tx] ?? null;
    },
    zone: (zoneId) => zoneById.get(zoneId),
    unlockArea(areaKey) {
      const a = areas.find((x) => x.areaKey === areaKey);
      if (!a || a.unlocked) return false;
      a.unlocked = true;
      return true;
    },
    distanceToZonePx(zoneId, x, y) {
      const z = zoneById.get(zoneId);
      if (!z) return Number.POSITIVE_INFINITY;
      const left = z.rect.tx * TILE_PX;
      const top = z.rect.ty * TILE_PX;
      const dx = Math.max(left - x, 0, x - (left + z.rect.tw * TILE_PX));
      const dy = Math.max(top - y, 0, y - (top + z.rect.th * TILE_PX));
      return Math.hypot(dx, dy);
    },
  };
}
