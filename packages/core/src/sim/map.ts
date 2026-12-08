import { TILE_PX, type ZONE_MODES } from "@xom/protocol/enums";
import type { InteractTrigger } from "@xom/protocol/world";
import type { ZonePrivacy } from "#src/rules/zone.ts";
import type { MapInteractable } from "#src/sim/interactable.ts";
import { type Box, boxOverlapsShape, type PlacedShape, shapeBounds } from "#src/sim/shapes.ts";

export { TILE_PX };

export type ZoneMode = (typeof ZONE_MODES)[number];

export interface TileRect {
  tx: number;
  ty: number;
  tw: number;
  th: number;
}

export interface MapZoneData {
  zoneId: string;
  mapKey: string;
  name: string;
  privacy: ZonePrivacy;
  mode: ZoneMode;
  rect: TileRect;
}

export interface MapAreaData {
  areaKey: string;
  bounds: TileRect;
  gates: readonly TileRect[];
  unlocked: boolean;
}

export type ObstacleWhen = "always" | "closed" | "open";

export interface MapObstacle {
  shape: PlacedShape;
  doorKey?: string;
  when?: ObstacleWhen;
}

export interface MapDoor {
  doorKey: string;
  triggers: readonly PlacedShape[];
  trigger?: InteractTrigger;
  areaKey: string | null;
  zoneKey: string | null;
}

export interface MapData {
  mapKey: string;
  width: number;
  height: number;
  rows: readonly string[];
  zones: readonly MapZoneData[];
  areas: readonly MapAreaData[];
  spawns: readonly { tx: number; ty: number }[];
  obstacles?: readonly MapObstacle[];
  doors?: readonly MapDoor[];
  interactables?: readonly MapInteractable[];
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
  isBlockedTile(tx: number, ty: number): boolean;
  zoneIdAt(tx: number, ty: number): string | null;
  zone(zoneId: string): MapZoneData | undefined;
  unlockArea(areaKey: string): boolean;
  readonly doors: readonly MapDoor[];
  readonly interactables: readonly MapInteractable[];
  overlapsObstacle(box: Box, doorOpen?: (doorKey: string) => boolean): boolean;
  setDoorOpen(doorKey: string, open: boolean): boolean;
  isDoorOpen(doorKey: string): boolean;
  isDoorClosedOn(doorKey: string, box: Box): boolean;
  distanceToZonePx(zoneId: string, x: number, y: number): number;
}

export function obstacleBlocks(obstacle: MapObstacle, isDoorOpen: (doorKey: string) => boolean): boolean {
  if (obstacle.doorKey === undefined || obstacle.when === undefined || obstacle.when === "always")
    return true;
  return (obstacle.when === "open") === isDoorOpen(obstacle.doorKey);
}

export function distanceToTileRectPx(r: TileRect, x: number, y: number): number {
  const left = r.tx * TILE_PX;
  const top = r.ty * TILE_PX;
  const dx = Math.max(left - x, 0, x - (left + r.tw * TILE_PX));
  const dy = Math.max(top - y, 0, y - (top + r.th * TILE_PX));
  return Math.hypot(dx, dy);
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

  const doorOpen = new Map<string, boolean>((data.doors ?? []).map((d) => [d.doorKey, false]));
  const obstacles = data.obstacles ?? [];
  const closedShapes = new Map<string, PlacedShape[]>();
  for (const o of obstacles)
    if (o.doorKey !== undefined && o.when === "closed") {
      const list = closedShapes.get(o.doorKey);
      if (list) list.push(o.shape);
      else closedShapes.set(o.doorKey, [o.shape]);
    }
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
  const isDoorOpen = (doorKey: string) => doorOpen.get(doorKey) ?? false;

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
    interactables: data.interactables ?? [],
    overlapsObstacle(box, doorOpen = isDoorOpen) {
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
            if (obstacleBlocks(o, doorOpen) && boxOverlapsShape(box, o.shape)) return true;
          }
      return false;
    },
    setDoorOpen(doorKey, open) {
      const cur = doorOpen.get(doorKey);
      if (cur === undefined || cur === open) return false;
      doorOpen.set(doorKey, open);
      return true;
    },
    isDoorOpen,
    isDoorClosedOn: (doorKey, box) =>
      (closedShapes.get(doorKey) ?? []).some((shape) => boxOverlapsShape(box, shape)),
    distanceToZonePx(zoneId, x, y) {
      const z = zoneById.get(zoneId);
      return z ? distanceToTileRectPx(z.rect, x, y) : Number.POSITIVE_INFINITY;
    },
  };
}
