/**
 * Bản đồ cho SpaceSim: lưới ô chặn, zone (hình chữ nhật), area khoá, điểm spawn.
 * Dữ liệu thuần (plain object), sinh từ `grid.json` của `maps:build` (spec/12-world.md §4.7).
 * Đa giác zone chưa hỗ trợ (TODO): hiện chỉ hình chữ nhật theo ô.
 */
import type { ZONE_MODES, ZONE_PRIVACIES } from "../../../protocol/src/enums.ts";

/** 1 ô = 32 px thế giới (glossary). */
export const TILE_PX = 32;

export type ZoneMode = (typeof ZONE_MODES)[number];
export type ZonePrivacy = (typeof ZONE_PRIVACIES)[number];

export interface TileRect {
  tx: number;
  ty: number;
  tw: number;
  th: number;
}

export interface MapZoneData {
  zoneId: string;
  /** Khoá `zone:<key>` trong Tiled. */
  mapKey: string;
  name: string;
  privacy: ZonePrivacy;
  mode: ZoneMode;
  rect: TileRect;
}

export interface MapAreaData {
  areaKey: string;
  /** Phạm vi khu và ô `gate`: chặn hết khi chưa mở khoá. */
  bounds: TileRect;
  gates: readonly TileRect[];
  unlocked: boolean;
}

export interface MapData {
  mapKey: string;
  width: number;
  height: number;
  /** `height` chuỗi dài `width` ký tự; `#` = ô chặn, ký tự khác = đi được. */
  rows: readonly string[];
  zones: readonly MapZoneData[];
  areas: readonly MapAreaData[];
  /** Điểm spawn (ô). */
  spawns: readonly { tx: number; ty: number }[];
}

export interface SimMap {
  readonly mapKey: string;
  readonly width: number;
  readonly height: number;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly zones: readonly MapZoneData[];
  readonly areas: readonly MapAreaData[];
  readonly spawns: readonly { tx: number; ty: number }[];
  /** Ô chặn tĩnh (tường, ngoài biên, area chưa mở). */
  isBlockedTile(tx: number, ty: number): boolean;
  zoneIdAt(tx: number, ty: number): string | null;
  zone(zoneId: string): MapZoneData | undefined;
  /** Mở khoá area (world nạp lại va chạm). Trả false nếu không có area đó hoặc đã mở. */
  unlockArea(areaKey: string): boolean;
  /** Khoảng cách (px) từ điểm tới hình chữ nhật của zone; 0 nếu nằm trong. */
  distanceToZonePx(zoneId: string, x: number, y: number): number;
}

const inRect = (r: TileRect, tx: number, ty: number) =>
  tx >= r.tx && tx < r.tx + r.tw && ty >= r.ty && ty < r.ty + r.th;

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
