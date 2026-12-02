import { TILE_PX } from "@xom/protocol/enums";
import type Phaser from "phaser";
import { EMPTY_TILE, type RenderMap, tileFramePosition } from "#src/maps/render-map.ts";
import { wallTileDepth } from "#src/scene/depth.ts";
import { ensureTileset, tilesetTextureKey } from "#src/scene/tile-layers.ts";

const frameName = (index: number): string => `wall-tile-${index}`;

export class WallSprites {
  readonly baked: boolean;

  constructor(scene: Phaser.Scene, map: RenderMap) {
    const grid = map.walls;
    this.baked = ensureTileset(scene, map, "walls", grid);
    const key = tilesetTextureKey(map, "walls");
    const texture = scene.textures.get(key);
    const framed = new Set<number>();
    for (const [rowIndex, row] of grid.rows.entries())
      for (const [columnIndex, index] of row.entries()) {
        if (index === EMPTY_TILE) continue;
        if (!framed.has(index)) {
          const { x, y } = tileFramePosition(index);
          texture.add(frameName(index), 0, x, y, TILE_PX, TILE_PX);
          framed.add(index);
        }
        const tx = columnIndex - map.pad;
        const ty = rowIndex - map.pad;
        const sortY = grid.sortY[rowIndex]?.[columnIndex] as number;
        scene.add
          .image(tx * TILE_PX, ty * TILE_PX, key, frameName(index))
          .setOrigin(0, 0)
          .setDepth(wallTileDepth(tx, sortY));
      }
  }
}
