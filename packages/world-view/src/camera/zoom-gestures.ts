import type { ZoomDirection } from "#src/camera/zoom-presets.ts";

export const WHEEL_STEP_DELTA = 100;
export const WHEEL_COOLDOWN_MS = 150;
export const PINCH_STEP_RATIO = 1.25;

export type ZoomKeyAction = ZoomDirection | "near";

export function zoomActionForKey(key: string, code: string): ZoomKeyAction | null {
  if (key === "+" || code === "NumpadAdd") return "in";
  if (key === "-" || code === "NumpadSubtract") return "out";
  if (key === "0" || code === "Numpad0") return "near";
  return null;
}

export class WheelStepper {
  private sum = 0;
  private lastStepAt = Number.NEGATIVE_INFINITY;

  push(deltaY: number, now: number): ZoomDirection | null {
    if (now - this.lastStepAt < WHEEL_COOLDOWN_MS) return null;
    if (this.sum !== 0 && Math.sign(deltaY) !== Math.sign(this.sum)) this.sum = 0;
    this.sum += deltaY;
    if (Math.abs(this.sum) < WHEEL_STEP_DELTA) return null;
    const direction = this.sum < 0 ? "in" : "out";
    this.sum = 0;
    this.lastStepAt = now;
    return direction;
  }
}

export class PinchStepper {
  private base: number | null = null;

  move(distance: number): ZoomDirection | null {
    if (this.base === null || this.base <= 0) {
      this.base = distance;
      return null;
    }
    const ratio = distance / this.base;
    if (ratio >= PINCH_STEP_RATIO) return this.stepped(distance, "in");
    if (ratio <= 1 / PINCH_STEP_RATIO) return this.stepped(distance, "out");
    return null;
  }

  end(): void {
    this.base = null;
  }

  private stepped(distance: number, direction: ZoomDirection): ZoomDirection {
    this.base = distance;
    return direction;
  }
}
