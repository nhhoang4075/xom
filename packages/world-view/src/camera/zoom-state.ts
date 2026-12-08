import { defaultZoom } from "#src/camera/zoom.ts";
import {
  fitZoom,
  MIN_ZOOM,
  type Size,
  stepStop,
  type ZoomDirection,
  zoomStops,
} from "#src/camera/zoom-presets.ts";

type Choice = { kind: "default" } | { kind: "preset"; zoom: number } | { kind: "fit" };

export class ZoomState {
  private choice: Choice = { kind: "default" };

  constructor(private readonly mapPx: Size) {}

  zoom(viewport: Size): number {
    switch (this.choice.kind) {
      case "default":
        return defaultZoom(viewport.width);
      case "preset":
        return this.choice.zoom;
      case "fit": {
        const fit = fitZoom(viewport, this.mapPx);
        if (!Number.isFinite(fit) || fit <= 0) return defaultZoom(viewport.width);
        return Math.max(fit, MIN_ZOOM);
      }
    }
  }

  fit(): void {
    this.choice = { kind: "fit" };
  }

  step(direction: ZoomDirection, viewport: Size): number {
    const stop = stepStop(zoomStops(fitZoom(viewport, this.mapPx)), this.zoom(viewport), direction);
    this.choice = stop.fit ? { kind: "fit" } : { kind: "preset", zoom: stop.zoom };
    return stop.zoom;
  }
}
