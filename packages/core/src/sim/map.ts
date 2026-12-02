/**
 * Bản đồ cho SpaceSim: lưới ô chặn, zone (hình chữ nhật), area khoá, điểm spawn.
 * Dữ liệu thuần (plain object), sinh từ `grid.json` của `maps:build` (spec/12-world.md §4.7).
 * Đa giác zone chưa hỗ trợ (TODO): hiện chỉ hình chữ nhật theo ô.
 */
import { TILE_PX, type ZONE_MODES } from "@xom/protocol/enums";
import type { InteractTrigger } from "@xom/protocol/world";
import type { ZonePrivacy } from "#src/rules/zone.ts";
import { type Box, boxOverlapsShape, type PlacedShape, shapeBounds } from "#src/sim/shapes.ts";

/** Kích thước một ô (tile) = 32 px thế giới (glossary). Nguồn duy nhất ở `@xom/protocol/enums`. */
export { TILE_PX };

/** Chế độ zone: `talk` (cả zone nghe nhau), `quiet` (chỉ chat, không mic), `stage` (chỉ người trên sân khấu nói). Lấy từ `ZONE_MODES` của protocol. */
export type ZoneMode = (typeof ZONE_MODES)[number];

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

/** When an obstacle blocks: always, only while its door is closed, or only while its door is open. */
export type ObstacleWhen = "always" | "closed" | "open";

/** One blocking shape already placed in map coordinates (origin top-left, y down). */
export interface MapObstacle {
  /** Shape in map coordinates. */
  shape: PlacedShape;
  /** Door this obstacle belongs to; absent for static walls and items. */
  doorKey?: string;
  /** Door state in which the obstacle blocks; default `always`. Ignored without `doorKey`. */
  when?: ObstacleWhen;
}

/** A door with `auto` trigger: it is open while a character foot point is inside any trigger shape, closed otherwise. */
export interface MapDoor {
  /** Door key, shared with {@link MapObstacle.doorKey}. */
  doorKey: string;
  /** Trigger (`interact`) shapes in map coordinates. */
  triggers: readonly PlacedShape[];
  /** How the door is triggered; absent means `auto`. Only `auto` is handled at v1. */
  trigger?: InteractTrigger;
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
  /** Blocking shapes in map coordinates (walls and items with colliders). Items without shapes do not block. */
  obstacles?: readonly MapObstacle[];
  /** Doors referenced by `obstacles`. All doors start closed. */
  doors?: readonly MapDoor[];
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
  /** Doors of the map (trigger shapes in map coordinates). */
  readonly doors: readonly MapDoor[];
  /** Whether the box overlaps a blocking obstacle, given the current door states. Touching edges does not count. */
  overlapsObstacle(box: Box): boolean;
  /** Sets a door open or closed. Returns `false` if the door is unknown or already in that state. */
  setDoorOpen(doorKey: string, open: boolean): boolean;
  /** Whether the door is open; `false` for an unknown door. */
  isDoorOpen(doorKey: string): boolean;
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

  // Obstacles are bucketed by the tiles their bounding box touches, so a foot-box query checks nearby ones only.
  const doorOpen = new Map<string, boolean>((data.doors ?? []).map((d) => [d.doorKey, false]));
  const obstacles = data.obstacles ?? [];
  const buckets = new Map<number, number[]>();
  const clampTx = (t: number) => Math.min(Math.max(t, 0), width - 1);
  const clampTy = (t: number) => Math.min(Math.max(t, 0), height - 1);
  obstacles.forEach((o, i) => {
    const b = shapeBounds(o.shape);
    const tx1 = clampTx(Math.floor(b.right / TILE_PX));
    const ty1 = clampTy(Math.floor(b.bottom / TILE_PX));
    for (let ty = clampTy(Math.floor(b.top / TILE_PX)); ty <= ty1; ty++)
      for (let tx = clampTx(Math.floor(b.left / TILE_PX)); tx <= tx1; tx++) {
        const key = ty * width + tx;
        const list = buckets.get(key);
        if (list) list.push(i);
        else buckets.set(key, [i]);
      }
  });
  const blocking = (o: MapObstacle): boolean => {
    if (o.doorKey === undefined || o.when === undefined || o.when === "always") return true;
    const open = doorOpen.get(o.doorKey) ?? false;
    return o.when === "open" ? open : !open;
  };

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
    doors: data.doors ?? [],
    overlapsObstacle(box) {
      if (obstacles.length === 0) return false;
      const tx0 = clampTx(Math.floor(box.left / TILE_PX));
      const tx1 = clampTx(Math.floor(box.right / TILE_PX));
      const ty0 = clampTy(Math.floor(box.top / TILE_PX));
      const ty1 = clampTy(Math.floor(box.bottom / TILE_PX));
      const seen = new Set<number>();
      for (let ty = ty0; ty <= ty1; ty++)
        for (let tx = tx0; tx <= tx1; tx++)
          for (const i of buckets.get(ty * width + tx) ?? []) {
            if (seen.has(i)) continue;
            seen.add(i);
            const o = obstacles[i] as MapObstacle;
            if (blocking(o) && boxOverlapsShape(box, o.shape)) return true;
          }
      return false;
    },
    setDoorOpen(doorKey, open) {
      const cur = doorOpen.get(doorKey);
      if (cur === undefined || cur === open) return false;
      doorOpen.set(doorKey, open);
      return true;
    },
    isDoorOpen: (doorKey) => doorOpen.get(doorKey) ?? false,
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
