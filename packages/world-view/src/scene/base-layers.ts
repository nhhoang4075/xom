/**
 * Composites the floor, floor shadow and wall layers into three offscreen canvases (one per depth layer).
 * Sheets are the 2x exports from `assets:build`; a missing sheet falls back to flat coloured tiles (spec/_decisions.md).
 */

import { TILE_PX } from "@xom/protocol/enums";
import {
  ART_SCALE,
  ART_TILE_PX,
  EMPTY_CELL,
  PALETTE_CHARS,
  type RenderMap,
  type SheetKey,
  type TileLayer,
} from "#src/maps/render-map.ts";

/** Loaded sheet images; a sheet that failed to load is absent. */
export type Sheets = Partial<Record<SheetKey, CanvasImageSource>>;

/** The three offscreen layers, each `(width + 2 pad) x (height + 2 pad)` tiles. */
export interface BaseLayers {
  floor: HTMLCanvasElement;
  shadows: HTMLCanvasElement;
  walls: HTMLCanvasElement;
}

/** Flat colour of a wall sheet blit when its sheet is missing. */
const FALLBACK_BLIT_COLOR: Partial<Record<SheetKey, string>> = { walls: "#aeb4c8", borders: "#7c8098" };

function newLayer(map: RenderMap): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = (map.width + 2 * map.pad) * TILE_PX;
  c.height = (map.height + 2 * map.pad) * TILE_PX;
  return c;
}

function drawTileLayer(
  ctx: CanvasRenderingContext2D,
  layer: TileLayer,
  sheet: CanvasImageSource | undefined,
  pad: number,
) {
  const size = ART_TILE_PX * ART_SCALE;
  layer.rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x] as string;
      if (ch === EMPTY_CELL) continue;
      const pick = layer.palette[PALETTE_CHARS.indexOf(ch)];
      if (!pick) continue;
      const [col, r, color] = pick;
      const dx = (x + pad) * TILE_PX;
      const dy = (y + pad) * TILE_PX;
      if (sheet && col >= 0) ctx.drawImage(sheet, col * size, r * size, size, size, dx, dy, TILE_PX, TILE_PX);
      else if (layer.sheet !== "shadows") {
        ctx.fillStyle = color;
        ctx.fillRect(dx, dy, TILE_PX, TILE_PX);
      }
    }
  });
}

/** Draws the base layers of `map`. The caller turns each canvas into a texture. */
export function drawBaseLayers(map: RenderMap, sheets: Sheets): BaseLayers {
  const layers: BaseLayers = { floor: newLayer(map), shadows: newLayer(map), walls: newLayer(map) };
  const off = map.pad * TILE_PX;
  const S = ART_SCALE;
  const ctxOf = (c: HTMLCanvasElement) => {
    const ctx = c.getContext("2d") as CanvasRenderingContext2D;
    ctx.imageSmoothingEnabled = false;
    return ctx;
  };

  drawTileLayer(ctxOf(layers.floor), map.floor, sheets[map.floor.sheet], map.pad);
  drawTileLayer(ctxOf(layers.shadows), map.floorShadows, sheets[map.floorShadows.sheet], map.pad);

  const g = ctxOf(layers.walls);
  for (const op of map.walls) {
    if (op[0] === "fill") {
      const [, color, x, y, w, h] = op;
      g.fillStyle = color;
      g.fillRect(x * S + off, y * S + off, w * S, h * S);
      continue;
    }
    const [, sheetKey, sx, sy, sw, sh, dx, dy, dw, dh] = op;
    const sheet = sheets[sheetKey];
    if (sheet) g.drawImage(sheet, sx * S, sy * S, sw * S, sh * S, dx * S + off, dy * S + off, dw * S, dh * S);
    else {
      g.fillStyle = FALLBACK_BLIT_COLOR[sheetKey] ?? "#8c90a8";
      g.fillRect(dx * S + off, dy * S + off, dw * S, dh * S);
    }
  }
  return layers;
}
