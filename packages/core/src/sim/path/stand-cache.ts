import type { SimMap } from "#src/sim/map.ts";
import { canStand, type MovementMap, type StandContext } from "#src/sim/movement.ts";

type StandStateMap = Pick<SimMap, "areas" | "doors" | "zones" | "placedShapesRevision">;

interface StandSource {
  view: MovementMap;
  map: StandStateMap;
  doorOpen: (doorKey: string) => boolean;
}

const LAST_STAMP = 0x7fffffff;

const sources = new WeakMap<StandContext, StandSource>();
const mapIds = new WeakMap<StandStateMap, number>();
let lastMapId = 0;

function mapId(map: StandStateMap): number {
  let id = mapIds.get(map);
  if (id === undefined) {
    id = ++lastMapId;
    mapIds.set(map, id);
  }
  return id;
}

export function trackStandState(
  ctx: StandContext,
  map: StandStateMap,
  doorOpen: (doorKey: string) => boolean,
): void {
  sources.set(ctx, { view: ctx.map, map, doorOpen });
}

export function standStateKey(ctx: StandContext, layout: readonly number[]): string | null {
  const source = sources.get(ctx);
  if (!source || source.view !== ctx.map) return null;
  const { map, doorOpen } = source;
  return JSON.stringify([
    mapId(map),
    map.placedShapesRevision,
    layout,
    ctx.currentZoneId,
    map.areas.map((a) => a.unlocked),
    map.doors.map((d) => doorOpen(d.doorKey)),
    map.zones.map((z) => z.zoneId === ctx.currentZoneId || ctx.entry(z.zoneId).allow),
  ]);
}

export class StandCache {
  private cells = new Uint32Array(0);
  private stamp = 0;
  private key: string | null = null;

  open(size: number, key: string | null): void {
    let stale = key === null || key !== this.key;
    if (size > this.cells.length) {
      this.cells = new Uint32Array(size);
      this.stamp = 0;
      stale = true;
    }
    if (stale) {
      if (this.stamp === LAST_STAMP) {
        this.cells.fill(0);
        this.stamp = 0;
      }
      this.stamp++;
    }
    this.key = key;
  }

  free(index: number, ctx: StandContext, x: number, y: number, elevation: number): boolean {
    const cell = this.cells[index] as number;
    if (cell >>> 1 === this.stamp) return (cell & 1) === 1;
    const stands = canStand(ctx, x, y, elevation) === true;
    this.cells[index] = this.stamp * 2 + (stands ? 1 : 0);
    return stands;
  }
}
