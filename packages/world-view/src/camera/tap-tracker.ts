export const TAP_SLOP_PX = 8;

export interface PointerSample {
  id: number;
  x: number;
  y: number;
}

export class TapTracker {
  private press: PointerSample | null = null;
  private readonly down = new Set<number>();

  start(pointer: PointerSample): void {
    this.down.add(pointer.id);
    this.press = this.down.size === 1 ? { id: pointer.id, x: pointer.x, y: pointer.y } : null;
  }

  move(pointer: PointerSample): void {
    if (this.press?.id === pointer.id && this.strayed(pointer)) this.press = null;
  }

  end(pointer: PointerSample): boolean {
    this.down.delete(pointer.id);
    const tapped = this.press?.id === pointer.id && !this.strayed(pointer);
    this.press = null;
    return tapped;
  }

  private strayed(pointer: PointerSample): boolean {
    return (
      this.press !== null && Math.hypot(pointer.x - this.press.x, pointer.y - this.press.y) > TAP_SLOP_PX
    );
  }
}
