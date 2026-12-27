import { TILE_PX } from "@xom/protocol/enums";
import Phaser from "phaser";
import type { RenderMap } from "#src/maps/render-map.ts";
import { DEPTH } from "#src/scene/depth.ts";
import type { WorldColors, ZoneSnapshot } from "#src/scene-input.ts";

export class ZoneOverlay {
  private readonly shapes: Phaser.GameObjects.Graphics;

  constructor(
    scene: Phaser.Scene,
    private readonly map: RenderMap,
    private readonly colors: WorldColors,
  ) {
    this.shapes = scene.add.graphics().setDepth(DEPTH.floorDecor);
    this.redraw();
  }

  update(_zones: Iterable<ZoneSnapshot>, _zoom: number): void {}

  private redraw(): void {
    const g = this.shapes.clear();
    g.fillStyle(Phaser.Display.Color.ValueToColor(this.colors.area).color, 0.18);
    for (const a of this.map.areas)
      g.fillRect(a.bounds.tx * TILE_PX, a.bounds.ty * TILE_PX, a.bounds.tw * TILE_PX, a.bounds.th * TILE_PX);
  }
}
