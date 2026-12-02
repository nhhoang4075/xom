import type { MapAreaData, MapZoneData, TileRect } from "@xom/core/sim";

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
