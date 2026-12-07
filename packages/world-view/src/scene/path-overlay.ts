import Phaser from "phaser";
import { indicatorScale } from "#src/camera/zoom.ts";
import { type DotPoint, pathDots } from "#src/path/path-dots.ts";
import { DEPTH } from "#src/scene/depth.ts";

const DOT_RADIUS_PX = 2.5;
const DOT_ALPHA = 0.5;

export class PathOverlay {
  private readonly shapes: Phaser.GameObjects.Graphics;
  private readonly color: number;
  private empty = true;

  constructor(scene: Phaser.Scene, color: string) {
    this.shapes = scene.add.graphics().setDepth(DEPTH.shadows);
    this.color = Phaser.Display.Color.ValueToColor(color).color;
  }

  update(route: readonly DotPoint[], zoom: number): void {
    const dots = pathDots(route);
    if (dots.length === 0 && this.empty) return;
    this.empty = dots.length === 0;
    const g = this.shapes.clear();
    g.fillStyle(this.color, DOT_ALPHA);
    const radius = DOT_RADIUS_PX * Math.max(1, indicatorScale(zoom));
    for (const dot of dots) g.fillCircle(dot.x, dot.y, radius);
  }
}
