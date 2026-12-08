import { defaultZoom } from "#src/camera/zoom.ts";
import { MIN_ZOOM, stepStop, ZOOM_STOPS, type ZoomDirection } from "#src/camera/zoom-presets.ts";

type Choice = { kind: "default" } | { kind: "preset"; zoom: number };

export class ZoomState {
  private choice: Choice = { kind: "default" };

  zoom(viewportWidth: number): number {
    return this.choice.kind === "preset" ? this.choice.zoom : defaultZoom(viewportWidth);
  }

  step(direction: ZoomDirection, viewportWidth: number): number {
    const stop = stepStop(ZOOM_STOPS, this.zoom(viewportWidth), direction);
    this.choice = { kind: "preset", zoom: stop.zoom };
    return stop.zoom;
  }

  overview(): void {
    this.choice = { kind: "preset", zoom: MIN_ZOOM };
  }
}
