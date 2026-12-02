/**
 * The base layers (floor, floor shadows, walls) as Phaser 4 `TilemapGPULayer`s at depths 0, 2, 3 (spec/12 §3.1, §5).
 * Tilesets come from `assets:build` (1 px extruded borders); a missing tileset falls back to a flat-colour one built in code.
 */

import { TILE_PX } from "@xom/protocol/enums";
import type Phaser from "phaser";
import {
  BASE_LAYERS,
  type BaseLayer,
  gridOf,
  type RenderMap,
  TILESET_COLUMNS,
  TILESET_EXTRUDE,
  TILESET_MARGIN,
  TILESET_SPACING,
  type TileGrid,
  tilesetFile,
} from "#src/maps/render-map.ts";
import { DEPTH } from "#src/scene/depth.ts";

const LAYER_DEPTH: Record<BaseLayer, number> = {
  floor: DEPTH.floor,
  shadows: DEPTH.shadows,
  walls: DEPTH.walls,
};

const textureKey = (map: RenderMap, layer: BaseLayer) => `tileset-${map.mapKey}-${layer}`;

/** Queues the baked tilesets of a drawn map for loading. A missing file only fires `loaderror`; the fallback takes over. */
export function loadTilesets(scene: Phaser.Scene, map: RenderMap, assetBase: string): void {
  if (!map.drawn) return;
  for (const layer of BASE_LAYERS)
    scene.load.image(textureKey(map, layer), `${assetBase}/${tilesetFile(map.mapKey, layer)}`);
}

/** A tileset image with the same layout as the baked one where each tile (and its border) is its flat colour. */
function flatTileset(grid: TileGrid): HTMLCanvasElement {
  const stride = TILE_PX + TILESET_SPACING;
  const c = document.createElement("canvas");
  c.width = TILESET_MARGIN + TILESET_COLUMNS * stride;
  c.height = TILESET_MARGIN + Math.max(1, Math.ceil(grid.tiles.length / TILESET_COLUMNS)) * stride;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  grid.tiles.forEach((t, i) => {
    g.fillStyle = t.color;
    const x = TILESET_MARGIN + (i % TILESET_COLUMNS) * stride;
    const y = TILESET_MARGIN + Math.floor(i / TILESET_COLUMNS) * stride;
    g.fillRect(
      x - TILESET_EXTRUDE,
      y - TILESET_EXTRUDE,
      TILE_PX + 2 * TILESET_EXTRUDE,
      TILE_PX + 2 * TILESET_EXTRUDE,
    );
  });
  return c;
}

/** Adds the three base layers of `map` to the scene. Returns true when every layer used a baked tileset. */
export function addBaseLayers(scene: Phaser.Scene, map: RenderMap): boolean {
  const origin = -map.pad * TILE_PX;
  let allBaked = true;
  for (const layer of BASE_LAYERS) {
    const grid = gridOf(map, layer);
    const key = textureKey(map, layer);
    if (!scene.textures.exists(key)) {
      allBaked = false;
      scene.textures.addCanvas(key, flatTileset(grid));
    }
    const tilemap = scene.make.tilemap({
      data: grid.rows.map((r) => [...r]),
      tileWidth: TILE_PX,
      tileHeight: TILE_PX,
    });
    const tileset = tilemap.addTilesetImage(layer, key, TILE_PX, TILE_PX, TILESET_MARGIN, TILESET_SPACING);
    if (!tileset) throw new Error(`world-view: tileset ${key} could not be created`);
    // The layer sits at (0, 0) inside a container that carries the map origin. Phaser 4.2.1's TilemapGPULayer submitter
    // applies the layer's own position twice, so a non-zero layer position lands at 2x; (0, 0) is immune to that, and
    // the container offset goes through the normal parent matrix. This stays correct if Phaser fixes the bug.
    const created = tilemap.createLayer(0, tileset, 0, 0, true);
    if (!created) throw new Error(`world-view: layer ${layer} could not be created`);
    const holder = scene.add.container(origin, origin, [created]);
    holder.setDepth(LAYER_DEPTH[layer]);
  }
  return allBaked;
}
