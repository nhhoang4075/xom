export type MapPoint = { x: number; y: number };

export interface MapPing extends MapPoint {
  zoneId: string | null;
  t: number;
  expiresAt: number;
}

export function mapPingKey(ping: MapPing): string {
  return `${ping.zoneId}:${ping.t}:${ping.x}:${ping.y}`;
}

export class MapPingBuffer {
  private pings: readonly MapPing[] = [];

  show(ping: MapPing, zoneId: string | null, now: number): void {
    if (
      ping.zoneId !== zoneId ||
      ![ping.x, ping.y, ping.t, ping.expiresAt].every(Number.isFinite) ||
      ping.expiresAt <= now
    ) {
      return;
    }
    const active = this.visible(zoneId, now);
    const key = mapPingKey(ping);
    if (!active.some((item) => mapPingKey(item) === key)) this.pings = [...active, ping];
  }

  visible(zoneId: string | null, now: number): readonly MapPing[] {
    const active = (ping: MapPing) => ping.zoneId === zoneId && ping.expiresAt > now;
    if (this.pings.some((ping) => !active(ping))) this.pings = this.pings.filter(active);
    return this.pings;
  }

  clear(): void {
    if (this.pings.length > 0) this.pings = [];
  }
}

type Target = { kind: "walk" | "ping"; point: MapPoint } | { kind: "skip" };

export class MapPingSelection {
  private zoneId: string | null = null;
  private active = false;

  get armed(): boolean {
    return this.active;
  }

  toggle(zoneId: string | null): boolean {
    this.active = !this.active;
    this.zoneId = this.active ? zoneId : null;
    return this.active;
  }

  cancel(): void {
    this.active = false;
    this.zoneId = null;
  }

  select(point: MapPoint, zoneId: string | null): Target {
    if (!this.armed) return { kind: "walk", point };
    const valid =
      this.zoneId === zoneId &&
      [point.x, point.y].every((value) => Number.isFinite(value) && value >= 0 && value <= 1_000_000);
    this.cancel();
    return valid
      ? { kind: "ping", point: { x: Math.floor(point.x), y: Math.floor(point.y) } }
      : { kind: "skip" };
  }
}

export function mapPingViewportPoint(
  point: MapPoint,
  rect: MapPoint & { width: number; height: number },
  viewport: { width: number; height: number },
): MapPoint | null {
  if (rect.width <= 0 || rect.height <= 0 || viewport.width <= 0 || viewport.height <= 0) return null;
  const x = ((point.x - rect.x) / rect.width) * viewport.width;
  const y = ((point.y - rect.y) / rect.height) * viewport.height;
  if (x < 0 || y < 0 || x >= viewport.width || y >= viewport.height) return null;
  return { x: Math.round(x), y: Math.round(y) };
}
