/** Data the scene draws for one map: floor, walls, zones. Pure data, produced by `maps:build` or {@link flatRenderMap}. */
import type { MapAreaData, MapZoneData, TileRect } from "@xom/core/sim";

/** Art pixels per tile in the LimeZu sheets (spec/12 §1.3). */
export const ART_TILE_PX = 16;
/** Sheets are exported 2x with nearest-neighbour so one tile is 32 px (spec/12 §1.3). */
export const ART_SCALE = 2;
/** Characters a {@link TileLayer} row uses to point into its palette; `.` marks an empty cell. */
export const PALETTE_CHARS = "0123456789abcdefghijklmnopqrstuvwxyz";
/** Marks an empty cell in a {@link TileLayer} row. */
export const EMPTY_CELL = ".";

/** The sheets `assets:build` exports from LimeZu Room Builder. */
export type SheetKey = "floors" | "shadows" | "walls" | "borders";

/** A tile of a sheet (`col`, `row` in art tiles; `col` < 0 means no art, flat colour only) and the flat colour used when the sheet is missing. */
export type TilePick = readonly [col: number, row: number, color: string];

/** One tile per cell: `rows[y][x]` is a {@link PALETTE_CHARS} index into `palette`, or {@link EMPTY_CELL}. */
export interface TileLayer {
  /** Sheet the palette tiles come from. */
  sheet: SheetKey;
  palette: readonly TilePick[];
  rows: readonly string[];
}

/** A draw command in art pixels relative to the map origin (top-left of tile 0,0); multiplied by {@link ART_SCALE} at draw time. */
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

/** A zone as drawn: the static part of `ZoneView`, matched with the live state by `mapKey`. */
export type RenderZone = Pick<MapZoneData, "mapKey" | "name" | "privacy" | "mode" | "rect">;

/** An unlockable area as drawn (tinted while locked). */
export type RenderArea = Pick<MapAreaData, "areaKey"> & { bounds: TileRect };

/** Everything the scene needs to draw one map. */
export interface RenderMap {
  mapKey: string;
  /** Width in tiles. */
  width: number;
  /** Height in tiles. */
  height: number;
  /** Tiles of margin the wall layer may draw outside the map (tall walls rise above row 0). */
  pad: number;
  /** Colour behind the map. */
  outside: string;
  /** Layer `floor` (depth 0). */
  floor: TileLayer;
  /** Layer of floor shadows (depth 2). */
  floorShadows: TileLayer;
  /** Layer `walls` (depth 3), drawn in order. */
  walls: readonly DrawOp[];
  zones: readonly RenderZone[];
  areas: readonly RenderArea[];
  spawns: readonly { tx: number; ty: number }[];
  /** Character foot box in world px (collision, `hitbox` of the drawn collision file); used by the debug overlay. */
  hitbox: { w: number; h: number };
}
