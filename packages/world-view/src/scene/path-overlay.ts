import Phaser from "phaser";
import { indicatorScale } from "#src/camera/zoom.ts";
import { markerFrame } from "#src/path/destination-marker.ts";
import { type DotPoint, pathDots } from "#src/path/path-dots.ts";
import { floorDepth } from "#src/scene/depth.ts";

const DOT_RADIUS_PX = 2.5;
const DOT_ALPHA = 0.5;
const MARKER_LINE_PX = 2;
const CORNER_ARM_PX = 4;
const SAME_DESTINATION_PX = 4;

function prefersReducedMotion(): boolean {
  const chosen = document.documentElement.dataset.motion;
  if (chosen) return chosen === "reduce";
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export class PathOverlay {
  private readonly layers = new Map<number, Phaser.GameObjects.Graphics>();
  private readonly color: number;
  private destination: (DotPoint & { since: number }) | null = null;
  private empty = true;

  constructor(
    private readonly scene: Phaser.Scene,
    color: string,
    private readonly elevationAt: (x: number, y: number) => number,
  ) {
    this.color = Phaser.Display.Color.ValueToColor(color).color;
  }

  update(route: readonly DotPoint[], zoom: number, now: number): void {
    const end = route.length > 1 ? route[route.length - 1] : undefined;
    if (!end && this.empty) return;
    this.empty = !end;
    for (const g of this.layers.values()) g.clear();
    if (!end) {
      this.destination = null;
      return;
    }
    const scale = Math.max(1, indicatorScale(zoom));
    for (const dot of pathDots(route))
      this.layerAt(dot)
        .fillStyle(this.color, DOT_ALPHA)
        .fillCircle(dot.x, dot.y, DOT_RADIUS_PX * scale);
    this.drawDestination(end, scale, now);
  }

  private layerAt(point: DotPoint): Phaser.GameObjects.Graphics {
    const elevation = this.elevationAt(point.x, point.y);
    let g = this.layers.get(elevation);
    if (!g) {
      g = this.scene.add.graphics().setDepth(floorDepth(elevation));
      this.layers.set(elevation, g);
    }
    return g;
  }

  private drawDestination(end: DotPoint, scale: number, now: number): void {
    const last = this.destination;
    if (!last || Math.hypot(end.x - last.x, end.y - last.y) > SAME_DESTINATION_PX)
      this.destination = { x: end.x, y: end.y, since: now };
    const frame = markerFrame(now - (this.destination?.since ?? now), prefersReducedMotion());
    this.drawCorners(end, frame.halfSize * scale, scale, frame.alpha);
  }

  private drawCorners(centre: DotPoint, half: number, scale: number, alpha: number): void {
    const arm = CORNER_ARM_PX * scale;
    const g = this.layerAt(centre).lineStyle(MARKER_LINE_PX * scale, this.color, alpha);
    for (const sx of [-1, 1])
      for (const sy of [-1, 1]) {
        const x = centre.x + sx * half;
        const y = centre.y + sy * half;
        g.beginPath();
        g.moveTo(x - sx * arm, y);
        g.lineTo(x, y);
        g.lineTo(x, y - sy * arm);
        g.strokePath();
      }
  }
}
