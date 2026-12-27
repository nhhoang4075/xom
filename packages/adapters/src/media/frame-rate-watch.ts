import { CAMERA_BACKGROUND_WINDOW_MS, isCameraBackgroundTooSlow } from "@xom/core/rules/media";

const WARM_UP_MS = 2_000;

export class FrameRateWatch {
  private frames = 0;
  private since: number | null = null;
  private warm = false;

  frame(): void {
    this.frames += 1;
  }

  check(now: number, running: boolean): boolean {
    if (!running) {
      this.since = null;
      this.warm = false;
      return false;
    }
    if (this.since === null) {
      this.restart(now);
      return false;
    }
    const elapsed = now - this.since;
    if (!this.warm) {
      if (elapsed >= WARM_UP_MS) {
        this.warm = true;
        this.restart(now);
      }
      return false;
    }
    if (elapsed < CAMERA_BACKGROUND_WINDOW_MS) return false;
    const slow = isCameraBackgroundTooSlow(this.frames, elapsed);
    this.restart(now);
    return slow;
  }

  private restart(now: number): void {
    this.frames = 0;
    this.since = now;
  }
}
