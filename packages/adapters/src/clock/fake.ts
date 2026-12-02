import type { Clock } from "@xom/core/ports/clock";

export class FakeClock implements Clock {
  constructor(private current: Date = new Date("2026-10-18T03:00:00.000Z")) {}
  now(): Date {
    return new Date(this.current);
  }
  set(d: Date): void {
    this.current = new Date(d);
  }
  advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
}
