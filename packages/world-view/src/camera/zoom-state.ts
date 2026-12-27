import { defaultZoom } from "#src/camera/zoom.ts";
import { stepStop, ZOOM_STOPS, type ZoomDirection } from "#src/camera/zoom-presets.ts";

export class ZoomState {
  private current = defaultZoom();

  zoom(): number {
    return this.current;
  }

  step(direction: ZoomDirection): number {
    this.current = stepStop(ZOOM_STOPS, this.current, direction).zoom;
    return this.current;
  }

  resetNear(): number {
    this.current = defaultZoom();
    return this.current;
  }
}
