import type { MapAreaData, MapZoneData, TileRect } from "@xom/core/sim";
import type { ColliderState } from "@xom/protocol/world";

export const ART_TILE_PX = 16;
export const ART_SCALE = 2;
export const EMPTY_TILE = -1;
export const TILESET_COLUMNS = 16;
export const TILESET_EXTRUDE = 1;
export const TILESET_MARGIN = 2;
export const TILESET_SPACING = 2;

export type SheetKey = "floors" | "shadows" | "walls" | "borders";

export type DrawOp =
  | readonly [
      "blit",
      SheetKey,
      sx: number,
      sy: number,
      sw: number,
      sh: number,
      dx: number,
      dy: number,
      dw: number,
      dh: number,
    ]
  | readonly ["fill", color: string, x: number, y: number, w: number, h: number];

export interface TileSpec {
  color: string;
  ops: readonly DrawOp[];
}

export interface TileGrid {
  tiles: readonly TileSpec[];
  rows: readonly (readonly number[])[];
}

export type RenderZone = Pick<MapZoneData, "mapKey" | "name" | "privacy" | "mode" | "rect">;

export type RenderArea = Pick<MapAreaData, "areaKey"> & { bounds: TileRect };

export const ITEM_GROUPS = ["floor-decor", "sorted", "wall-decor"] as const;
export type ItemGroup = (typeof ITEM_GROUPS)[number];

export type ItemPlacement = "floor" | "wall";

export type ItemStateName = "default" | ColliderState;

export interface ItemPiece {
  file: string;
  sx: number;
  sy: number;
  w: number;
  h: number;
  mask?: readonly (readonly [number, number])[];
  left: number;
  lift: number;
  layer: number;
}

export interface ItemState {
  name: ItemStateName;
  pieces: readonly ItemPiece[];
}

export interface ItemKind {
  key: string;
  frame: { w: number; h: number };
  states: readonly ItemState[];
  doorFrames?: number;
}

export interface ItemFootprint {
  tx: number;
  ty: number;
  tw: number;
  th: number;
}

export interface ItemShadow {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RenderItem {
  key: string;
  x: number;
  y: number;
  footprint: ItemFootprint;
  placement: ItemPlacement;
  group: ItemGroup;
  sortY: number;
  layer: number;
  shadow?: ItemShadow;
  doorKey?: string;
}

export interface RenderMap {
  mapKey: string;
  width: number;
  height: number;
  pad: number;
  outside: string;
  drawn: boolean;
  floor: TileGrid;
  floorShadows: TileGrid;
  walls: TileGrid;
  itemKinds: readonly ItemKind[];
  items: readonly RenderItem[];
  zones: readonly RenderZone[];
  areas: readonly RenderArea[];
  spawns: readonly { tx: number; ty: number }[];
  hitbox: { w: number; h: number };
}

export const BASE_LAYERS = ["floor", "shadows", "walls"] as const;
export type BaseLayer = (typeof BASE_LAYERS)[number];

export function tilesetFile(mapKey: string, layer: BaseLayer): string {
  return `${mapKey}-${layer}.png`;
}

export function gridOf(map: RenderMap, layer: BaseLayer): TileGrid {
  return layer === "floor" ? map.floor : layer === "shadows" ? map.floorShadows : map.walls;
}

export const itemFrameCount = (kind: ItemKind): number => kind.doorFrames ?? kind.states.length;

export function itemStateColumn(kind: ItemKind, name: ItemStateName): number {
  if (kind.doorFrames !== undefined) return name === "open" ? kind.doorFrames - 1 : 0;
  return Math.max(
    0,
    kind.states.findIndex((s) => s.name === name),
  );
}

export const kebabKey = (key: string): string => key.replaceAll("_", "-");

export function itemSheetFile(mapKey: string, itemKey: string): string {
  return `${mapKey}/items/${kebabKey(itemKey)}.png`;
}

export const itemTextureKey = (mapKey: string, itemKey: string): string => `item-${mapKey}-${itemKey}`;
