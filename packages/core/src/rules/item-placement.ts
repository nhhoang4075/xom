import type { DIRS } from "@xom/protocol/enums";
import type { CollisionShape } from "@xom/protocol/world";
import { type FurnitureItem, getFurniture } from "#src/catalog/items.ts";
import { type SimMap, TILE_PX, type TileRect } from "#src/sim/map.ts";
import { TEAM_OFFICE_DATA } from "#src/sim/maps/team-office.data.ts";
import teamOfficePlacement from "#src/sim/maps/team-office.placement.json";
import { footBox } from "#src/sim/movement.ts";
import { type Box, boxOverlapsShape, type PlacedShape, placeShapes } from "#src/sim/shapes.ts";

export interface ItemPlacementGeometry {
  floor: readonly string[];
  wallFaces: readonly string[];
  items: readonly TileRect[];
  wallDecor: readonly TileRect[];
  doors: readonly TileRect[];
}

type Dir = (typeof DIRS)[number];

export interface ItemPlacementPosition {
  tx: number;
  ty: number;
  dir: Dir;
}

export type PlacementFailure = "direction" | "floor" | "door" | "overlap" | "wall" | "zone" | "path";

export function templateItemPlacement(templateKey: string): ItemPlacementGeometry | undefined {
  return templateKey === "team_office" ? teamOfficePlacement : undefined;
}

interface FloorArt {
  sortY: number;
  collider?: { x: number; y: number; w: number; h: number };
}

const FLOOR_ART: Readonly<Record<string, FloorArt>> = {
  potted_plant: { sortY: 14, collider: { x: 6, y: 14, w: 20, h: 16 } },
  big_plant: { sortY: 18, collider: { x: 22, y: 18, w: 20, h: 20 } },
  floor_lamp: { sortY: 14, collider: { x: 2, y: 16, w: 26, h: 16 } },
  mascot_cat: { sortY: 6 },
  balloon_yellow: { sortY: 0 },
  balloon_blue: { sortY: 0 },
  balloon_red: { sortY: 0 },
  balloon_green: { sortY: 0 },
  easel: { sortY: 8, collider: { x: 0, y: 8, w: 30, h: 16 } },
  christmas_tree: { sortY: 8, collider: { x: 22, y: 8, w: 20, h: 24 } },
  snack_fridge: { sortY: 18, collider: { x: 6, y: 18, w: 52, h: 24 } },
  piano: { sortY: 0, collider: { x: 0, y: 0, w: 56, h: 32 } },
  gold_statue: { sortY: 18, collider: { x: 0, y: 18, w: 32, h: 24 } },
  recorder: { sortY: 2, collider: { x: 2, y: 2, w: 24, h: 16 } },
};

export function floorSortLift(itemKey: string): number {
  return FLOOR_ART[itemKey]?.sortY ?? 0;
}

export function placementColliders(item: FurnitureItem): readonly CollisionShape[] | undefined {
  if (item.placement === "wall" || item.itemKey === "rug") return [];
  if (item.itemKey === "radio") {
    return TEAM_OFFICE_DATA.items.find((placed) => placed.templateObjectKey === "pantry-radio")?.colliders
      .default;
  }
  const art = FLOOR_ART[item.itemKey];
  return art && (art.collider ? [{ type: "rect", ...art.collider }] : []);
}

const WALL_ITEM_HEIGHT: Partial<Record<string, number>> = {
  whiteboard: 2,
  note_board: 2,
  calendar: 1,
  fame_board: 2,
  projector: 2,
  wall_clock: 2,
  painting: 2,
};

export function wallItemHeight(itemKey: string): number | undefined {
  return WALL_ITEM_HEIGHT[itemKey];
}

function validDirection(itemKey: string, dir: Dir): boolean {
  if (itemKey === "mascot_cat" || itemKey === "recorder") return true;
  if (dir === "up") return itemKey === "bench" || itemKey === "sofa";
  return dir === "down";
}

export const MOVABLE_BUILTIN_ITEM_KEYS: ReadonlySet<string> = new Set(["recorder"]);

export function isEditableItem(item: { itemKey: string; builtin: boolean }): boolean {
  return !item.builtin || MOVABLE_BUILTIN_ITEM_KEYS.has(item.itemKey);
}

export function placedItemColliders(item: {
  itemKey: string;
  tx: number | null;
  ty: number | null;
  builtin: boolean;
  stored: boolean;
}): PlacedShape[] {
  if (!isEditableItem(item) || item.stored || item.tx === null || item.ty === null) return [];
  const definition = getFurniture(item.itemKey);
  const shapes = definition && placementColliders(definition);
  return shapes ? placeShapes(shapes, { x: item.tx * TILE_PX, y: (item.ty + 1) * TILE_PX }) : [];
}

export function itemFootprint(
  item: Pick<FurnitureItem, "footprint">,
  position: Pick<ItemPlacementPosition, "tx" | "ty">,
): TileRect {
  const { w, h } = item.footprint;
  return { tx: position.tx, ty: position.ty - h + 1, tw: w, th: h };
}

export interface OccupiedRect extends TileRect {
  onWall: boolean;
}

export function occupiedRect(
  item: Pick<FurnitureItem, "footprint" | "placement">,
  position: Pick<ItemPlacementPosition, "tx" | "ty">,
): OccupiedRect {
  return { ...itemFootprint(item, position), onWall: item.placement === "wall" };
}

function overlaps(a: TileRect, b: TileRect): boolean {
  return a.tx < b.tx + b.tw && a.tx + a.tw > b.tx && a.ty < b.ty + b.th && a.ty + a.th > b.ty;
}

function doorClearance(door: TileRect): TileRect {
  return door.tw > door.th
    ? { ...door, ty: door.ty - 1, th: door.th + 2 }
    : { ...door, tx: door.tx - 1, tw: door.tw + 2 };
}

const ADJACENT_TILES = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

function avatarAtTile(tx: number, ty: number): Box {
  return footBox({ x: (tx + 0.5) * TILE_PX, y: (ty + 0.5) * TILE_PX });
}

function reachedDoors(map: SimMap, geometry: ItemPlacementGeometry, colliders: readonly PlacedShape[]) {
  const { width, height } = map;
  const visited = new Uint8Array(width * height);
  const pending: number[] = [];
  const blocks = (box: Box) =>
    map.overlapsObstacle(box, () => true) || colliders.some((shape) => boxOverlapsShape(box, shape));
  const visit = (tx: number, ty: number, from?: Box) => {
    if (geometry.floor[ty]?.[tx] !== "." || map.isBlockedTile(tx, ty)) return;
    const index = ty * width + tx;
    if (visited[index]) return;
    const box = avatarAtTile(tx, ty);
    const swept = from
      ? {
          left: Math.min(box.left, from.left),
          top: Math.min(box.top, from.top),
          right: Math.max(box.right, from.right),
          bottom: Math.max(box.bottom, from.bottom),
        }
      : box;
    if (blocks(swept)) return;
    visited[index] = 1;
    pending.push(index);
  };

  for (const { tx, ty } of map.spawns) visit(tx, ty);
  for (const index of pending) {
    const tx = index % width;
    const ty = Math.floor(index / width);
    const from = avatarAtTile(tx, ty);
    for (const [dx, dy] of ADJACENT_TILES) visit(tx + dx, ty + dy, from);
  }

  return geometry.doors.map((door) => {
    const approach = doorClearance(door);
    for (let ty = Math.max(0, approach.ty); ty < Math.min(height, approach.ty + approach.th); ty++) {
      for (let tx = Math.max(0, approach.tx); tx < Math.min(width, approach.tx + approach.tw); tx++) {
        if (visited[ty * width + tx]) return true;
      }
    }
    return false;
  });
}

export function checkItemPlacement(input: {
  map: SimMap;
  geometry: ItemPlacementGeometry;
  item: FurnitureItem;
  position: ItemPlacementPosition;
  existingItems: readonly OccupiedRect[];
  existingColliders: readonly PlacedShape[];
  colliders: readonly PlacedShape[];
}): { ok: true; zoneId: string | null } | { ok: false; reason: PlacementFailure } {
  const { map, geometry, item, position, existingItems, existingColliders, colliders } = input;
  if (!validDirection(item.itemKey, position.dir)) return { ok: false, reason: "direction" };
  const footprint = itemFootprint(item, position);
  if (
    geometry.doors.some((door) => overlaps(footprint, doorClearance(door))) ||
    map.areas.some((area) => area.gates.some((gate) => overlaps(footprint, gate)))
  )
    return { ok: false, reason: "door" };

  const onWall = item.placement === "wall";
  if (
    geometry.items.some((rect) => overlaps(footprint, rect)) ||
    existingItems.some((rect) => rect.onWall === onWall && overlaps(footprint, rect))
  )
    return { ok: false, reason: "overlap" };

  const zoneIds = new Set<string | null>();
  for (let ty = footprint.ty; ty < footprint.ty + footprint.th; ty++) {
    for (let tx = footprint.tx; tx < footprint.tx + footprint.tw; tx++) {
      const tile = {
        left: tx * TILE_PX,
        top: ty * TILE_PX,
        right: (tx + 1) * TILE_PX,
        bottom: (ty + 1) * TILE_PX,
      };
      if (
        geometry.floor[ty]?.[tx] !== "." ||
        map.isBlockedTile(tx, ty) ||
        map.overlapsObstacle(tile, () => false, undefined, !onWall) ||
        (!onWall && existingColliders.some((shape) => boxOverlapsShape(tile, shape)))
      )
        return { ok: false, reason: "floor" };
      zoneIds.add(map.zoneIdAt(tx, ty));
    }
  }

  if (onWall) {
    const height = WALL_ITEM_HEIGHT[item.itemKey];
    if (
      height === undefined ||
      Array.from({ length: footprint.tw }, (_, i) => footprint.tx + i).some(
        (tx) => geometry.wallFaces[footprint.ty - 1]?.[tx] !== "#",
      ) ||
      geometry.wallDecor.some((rect) =>
        overlaps({ ...footprint, ty: footprint.ty - height, th: height }, rect),
      )
    )
      return { ok: false, reason: "wall" };
  }

  const [zoneId] = zoneIds;
  const singleZone = zoneIds.size === 1 ? (zoneId ?? null) : null;
  if (item.zoneOnly && !singleZone) return { ok: false, reason: "zone" };
  if (item.rooms) {
    const kind = map.zones.find((zone) => zone.zoneId === singleZone)?.kind;
    if (!kind || !item.rooms.includes(kind)) return { ok: false, reason: "zone" };
  }
  if (colliders.length > 0) {
    const before = reachedDoors(map, geometry, existingColliders);
    const after = reachedDoors(map, geometry, [...existingColliders, ...colliders]);
    if (before.some((reachable, i) => reachable && !after[i])) return { ok: false, reason: "path" };
  }
  return { ok: true, zoneId: singleZone };
}
