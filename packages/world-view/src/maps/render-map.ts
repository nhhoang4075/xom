/** Data the scene draws for one map: floor, walls, zones. Pure data, produced by `maps:build` or {@link flatRenderMap}. */
import type { MapAreaData, MapZoneData, TileRect } from "@xom/core/sim";

/** Art pixels per tile in the LimeZu sheets (spec/12 §1.3). */
export const ART_TILE_PX = 16;
/** Sheets are exported 2x with nearest-neighbour so one tile is 32 px (spec/12 §1.3). */
export const ART_SCALE = 2;
/** Cell value of an empty cell in a {@link TileGrid}. */
export const EMPTY_TILE = -1;
/** Tilesets are laid out `TILESET_COLUMNS` tiles per row. */
export const TILESET_COLUMNS = 16;
/** Extruded border around each tile in px: the tile's edge pixels repeated (spec/12 §3.1). */
export const TILESET_EXTRUDE = 1;
/**
 * Margin of a tileset image in px. Phaser 4.2.1's `TilemapGPULayer` shader steps by `tileSize + margin` (it ignores
 * `spacing`) and starts at `margin`, so the margin must equal the gap between tiles: 2 px = one extruded border each side.
 */
export const TILESET_MARGIN = 2;
/** Spacing between tiles in px (same value as the margin; used by Phaser's own frame maths). */
export const TILESET_SPACING = 2;

/** The sheets `assets:build` reads from LimeZu Room Builder. */
export type SheetKey = "floors" | "shadows" | "walls" | "borders";

/** A draw command for one tile, in art pixels relative to the tile's top-left; multiplied by {@link ART_SCALE} when baked. */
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

/** One distinct tile appearance: how `assets:build` bakes it and the flat colour used when the baked tileset is missing. */
export interface TileSpec {
  /** Flat colour of the tile in the no-atlas fallback. */
  color: string;
  /** Draw commands in order, bottom first. Empty for flat maps (no art). */
  ops: readonly DrawOp[];
}

/** One tile index per cell of the padded map: `rows[y][x]` indexes `tiles`, or is {@link EMPTY_TILE}. */
export interface TileGrid {
  tiles: readonly TileSpec[];
  rows: readonly (readonly number[])[];
}

/** A zone as drawn: the static part of `ZoneView`, matched with the live state by `mapKey`. */
export type RenderZone = Pick<MapZoneData, "mapKey" | "name" | "privacy" | "mode" | "rect">;

/** An unlockable area as drawn (tinted while locked). */
export type RenderArea = Pick<MapAreaData, "areaKey"> & { bounds: TileRect };

/** Everything the scene needs to draw one map. */
export interface RenderMap {
  mapKey: string;
  /** Width in tiles (without pad). */
  width: number;
  /** Height in tiles (without pad). */
  height: number;
  /** Tiles of margin the wall layer may draw outside the map (tall walls rise above row 0). */
  pad: number;
  /** Colour behind the map. */
  outside: string;
  /** True when `assets:build` bakes tilesets for this map; false maps always use the flat fallback tileset. */
  drawn: boolean;
  /** Layer `floor` (depth 0). Every grid covers `(width + 2 pad) x (height + 2 pad)` cells, origin `(-pad, -pad)`. */
  floor: TileGrid;
  /** Layer of floor shadows (depth 2). */
  floorShadows: TileGrid;
  /** Layer `walls` (depth 3), including tall walls stacked in the rows above their run. */
  walls: TileGrid;
  zones: readonly RenderZone[];
  areas: readonly RenderArea[];
  spawns: readonly { tx: number; ty: number }[];
  /** Character foot box in world px (collision, `hitbox` of the drawn collision file); used by the debug overlay. */
  hitbox: { w: number; h: number };
}

/** The three base layers of a map, bottom to top. */
export const BASE_LAYERS = ["floor", "shadows", "walls"] as const;
/** Name of a base layer. */
export type BaseLayer = (typeof BASE_LAYERS)[number];

/** File name of the baked tileset of a base layer of a drawn map, e.g. `team_office-floor.png`. */
export function tilesetFile(mapKey: string, layer: BaseLayer): string {
  return `${mapKey}-${layer}.png`;
}

/** The tile grid of a base layer. */
export function gridOf(map: RenderMap, layer: BaseLayer): TileGrid {
  return layer === "floor" ? map.floor : layer === "shadows" ? map.floorShadows : map.walls;
}
