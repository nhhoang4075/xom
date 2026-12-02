export const DOOR_FRAMES_PER_SECOND = 12;

const MS_PER_SECOND = 1000;

export class DoorAnimation {
  readonly frameCount: number;
  readonly framesPerSecond: number;
  private current = 0;
  private opening = false;
  private pending = 0;
  private lastMs: number | undefined;

  constructor(frameCount: number, framesPerSecond: number = DOOR_FRAMES_PER_SECOND) {
    this.frameCount = frameCount;
    this.framesPerSecond = framesPerSecond;
  }

  get frame(): number {
    return this.current;
  }

  get settled(): boolean {
    return this.current === this.targetFrame();
  }

  setOpen(open: boolean): void {
    if (open === this.opening) return;
    this.opening = open;
    this.pending = 0;
  }

  advance(nowMs: number): number {
    const elapsedMs = this.lastMs === undefined ? 0 : Math.max(0, nowMs - this.lastMs);
    this.lastMs = nowMs;
    if (this.settled) {
      this.pending = 0;
      return this.current;
    }
    this.pending += elapsedMs * this.framesPerSecond;
    const steps = Math.floor(this.pending / MS_PER_SECOND);
    this.pending -= steps * MS_PER_SECOND;
    const direction = this.opening ? 1 : -1;
    this.current = Math.min(this.frameCount - 1, Math.max(0, this.current + direction * steps));
    return this.current;
  }

  private targetFrame(): number {
    return this.opening ? this.frameCount - 1 : 0;
  }
}
