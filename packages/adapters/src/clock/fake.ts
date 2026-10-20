import type { Clock } from "@xom/core/ports/clock";

/** Đồng hồ cho test, chỉnh được bằng `set` và `advance`. Mặc định đứng ở 2026-10-18 03:00 UTC. */
export class FakeClock implements Clock {
  constructor(private current: Date = new Date("2026-10-18T03:00:00.000Z")) {}
  /** Thời điểm hiện tại của đồng hồ giả (bản sao, sửa không ảnh hưởng đồng hồ). */
  now(): Date {
    return new Date(this.current);
  }
  /** Đặt đồng hồ về thời điểm `d`. */
  set(d: Date): void {
    this.current = new Date(d);
  }
  /** Tua đồng hồ tới trước `ms` mili giây. */
  advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
}
