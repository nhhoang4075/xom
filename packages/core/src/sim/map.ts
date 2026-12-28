import { type DIRS, TILE_PX, type ZONE_KINDS, type ZONE_MODES } from "@xom/protocol/enums";
import type { InteractTrigger } from "@xom/protocol/world";
import type { ZonePrivacy } from "#src/rules/zone.ts";
import {
  boxOnSurfaces,
  GROUND_ELEVATION,
  type MapStairs,
  type MapSurface,
  pointOnStairs,
  validateElevations,
} from "#src/sim/elevation.ts";
import type { MapInteractable } from "#src/sim/interactable.ts";
import { type Box, boxOverlapsShape, type PlacedShape, pointInShape, shapeBounds } from "#src/sim/shapes.ts";

export type { MapStairs, MapSurface };
export { TILE_PX };

export type ZoneMode = (typeof ZONE_MODES)[number];
export type ZoneKind = (typeof ZONE_KINDS)[number];

export interface TemplateBuiltinItem {
  templateObjectKey: string;
  itemKey: string;
  tx: number;
  ty: number;
  dir: (typeof DIRS)[number];
  zoneKey: string | null;
}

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
  kind?: ZoneKind;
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
  elevation?: number;
}

export interface MapDoor {
  doorKey: string;
  triggers: readonly PlacedShape[];
  trigger?: InteractTrigger;
  areaKey: string | null;
  zoneKey: string | null;
  elevation?: number;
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
  surfaces?: readonly MapSurface[];
  stairs?: readonly MapStairs[];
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
  readonly stairs: readonly MapStairs[];
  readonly elevations: readonly number[];
  isBlockedTile(tx: number, ty: number, elevation?: number): boolean;
  onSurface(box: Box, elevation: number): boolean;
  topElevationAt(x: number, y: number): number;
  zoneIdAt(tx: number, ty: number): string | null;
  zone(zoneId: string): MapZoneData | undefined;
  unlockArea(areaKey: string): boolean;
  readonly doors: readonly MapDoor[];
  readonly interactables: readonly MapInteractable[];
  overlapsObstacle(
    box: Box,
    doorOpen?: (doorKey: string) => boolean,
    elevation?: number,
    withPlaced?: boolean,
  ): boolean;
  setDoorOpen(doorKey: string, open: boolean): boolean;
  addColliders(id: string, shapes: readonly PlacedShape[]): void;
  clearColliders(): void;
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

export const elevationOf = (thing: { elevation?: number }) => thing.elevation ?? GROUND_ELEVATION;

export function createMap(data: MapData): SimMap {
  const { width, height } = data;
  const surfaces = data.surfaces ?? [];
  const stairs = data.stairs ?? [];
  validateElevations(data.mapKey, surfaces, stairs);
  const surfacesAt = new Map<number, PlacedShape[]>();
  for (const s of surfaces) {
    const list = surfacesAt.get(s.elevation);
    if (list) list.push(s.shape);
    else surfacesAt.set(s.elevation, [s.shape]);
  }
  const elevations = [
    ...new Set([GROUND_ELEVATION, ...surfacesAt.keys(), ...stairs.flatMap((s) => [s.lower, s.upper])]),
  ].sort((a, b) => a - b);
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
  const placed = new Map<string, readonly PlacedShape[]>();
  const overlapsPlaced = (box: Box) => {
    for (const shapes of placed.values())
      if (shapes.some((shape) => boxOverlapsShape(box, shape))) return true;
    return false;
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
    stairs,
    elevations,
    isBlockedTile(tx, ty, elevation = GROUND_ELEVATION) {
      if (tx < 0 || ty < 0 || tx >= width || ty >= height) return true;
      if (elevation === GROUND_ELEVATION && wall[ty * width + tx]) return true;
      for (const a of areas)
        if (!a.unlocked && (inRect(a.bounds, tx, ty) || a.gates.some((g) => inRect(g, tx, ty)))) return true;
      return false;
    },
    onSurface: (box, elevation) => boxOnSurfaces(surfacesAt.get(elevation) ?? [], box),
    topElevationAt(x, y) {
      let top = GROUND_ELEVATION;
      for (const s of surfaces) if (s.elevation > top && pointInShape(s.shape, x, y)) top = s.elevation;
      for (const s of stairs) if (s.upper > top && pointOnStairs(s, x, y)) top = s.upper;
      return top;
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
    overlapsObstacle(box, doorOpen = isDoorOpen, elevation = GROUND_ELEVATION, withPlaced = true) {
      if (withPlaced && elevation === GROUND_ELEVATION && overlapsPlaced(box)) return true;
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
            if (elevationOf(o) !== elevation) continue;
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
    addColliders(id, shapes) {
      placed.set(id, shapes);
    },
    clearColliders: () => placed.clear(),
    isDoorOpen,
    isDoorClosedOn: (doorKey, box) =>
      (closedShapes.get(doorKey) ?? []).some((shape) => boxOverlapsShape(box, shape)),
    distanceToZonePx(zoneId, x, y) {
      const z = zoneById.get(zoneId);
      return z ? distanceToTileRectPx(z.rect, x, y) : Number.POSITIVE_INFINITY;
    },
  };
}
