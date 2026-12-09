import { TILE_PX } from "@xom/protocol/enums";
import type Phaser from "phaser";
import { worldAssetUrl } from "#src/assets/asset-url.ts";
import {
  OVER_LAYER,
  type RenderMap,
  TILESET_COLUMNS,
  TILESET_EXTRUDE,
  TILESET_MARGIN,
  TILESET_SPACING,
  type TileGrid,
  type TilesetLayer,
  tileFramePosition,
  tilesetFile,
  tilesetGrids,
} from "#src/maps/render-map.ts";
import { DEPTH } from "#src/scene/depth.ts";

interface LayerStyle {
  depth: number;
  gpu: boolean;
}

const LAYER_STYLE: Partial<Record<TilesetLayer, LayerStyle>> = {
  floor: { depth: DEPTH.floor, gpu: true },
  shadows: { depth: DEPTH.shadows, gpu: true },
  [OVER_LAYER]: { depth: DEPTH.over, gpu: false },
};

export const tilesetTextureKey = (map: RenderMap, layer: TilesetLayer): string =>
  `tileset-${map.mapKey}-${layer}`;

export function loadTilesets(scene: Phaser.Scene, map: RenderMap, assetsUrl: string): void {
  scene.load.crossOrigin = "anonymous";
  if (!map.drawn) return;
  for (const { layer } of tilesetGrids(map))
    scene.load.image(tilesetTextureKey(map, layer), worldAssetUrl(tilesetFile(map.mapKey, layer), assetsUrl));
}

function flatTileset(grid: TileGrid): HTMLCanvasElement {
  const stride = TILE_PX + TILESET_SPACING;
  const c = document.createElement("canvas");
  c.width = TILESET_MARGIN + TILESET_COLUMNS * stride;
  c.height = TILESET_MARGIN + Math.max(1, Math.ceil(grid.tiles.length / TILESET_COLUMNS)) * stride;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  grid.tiles.forEach((t, i) => {
    g.fillStyle = t.color;
    const { x, y } = tileFramePosition(i);
    g.fillRect(
      x - TILESET_EXTRUDE,
      y - TILESET_EXTRUDE,
      TILE_PX + 2 * TILESET_EXTRUDE,
      TILE_PX + 2 * TILESET_EXTRUDE,
    );
  });
  return c;
}

export function ensureTileset(
  scene: Phaser.Scene,
  map: RenderMap,
  layer: TilesetLayer,
  grid: TileGrid,
): boolean {
  const key = tilesetTextureKey(map, layer);
  if (scene.textures.exists(key)) return true;
  scene.textures.addCanvas(key, flatTileset(grid));
  return false;
}

function addTileLayer(
  scene: Phaser.Scene,
  map: RenderMap,
  layer: TilesetLayer,
  grid: TileGrid,
  style: LayerStyle,
): boolean {
  const origin = -map.pad * TILE_PX;
  const baked = ensureTileset(scene, map, layer, grid);
  const tilemap = scene.make.tilemap({
    data: grid.rows.map((r) => [...r]),
    tileWidth: TILE_PX,
    tileHeight: TILE_PX,
  });
  const tileset = tilemap.addTilesetImage(
    layer,
    tilesetTextureKey(map, layer),
    TILE_PX,
    TILE_PX,
    TILESET_MARGIN,
    TILESET_SPACING,
  );
  if (!tileset) throw new Error(`world-view: tileset ${tilesetTextureKey(map, layer)} could not be created`);
  const created = tilemap.createLayer(0, tileset, 0, 0, style.gpu);
  if (!created) throw new Error(`world-view: layer ${layer} could not be created`);
  scene.add.container(origin, origin, [created]).setDepth(style.depth);
  return baked;
}

export function addTileLayers(scene: Phaser.Scene, map: RenderMap): boolean {
  let allBaked = true;
  for (const { layer, grid } of tilesetGrids(map)) {
    const style = LAYER_STYLE[layer];
    if (style && !addTileLayer(scene, map, layer, grid, style)) allBaked = false;
  }
  return allBaked;
}
