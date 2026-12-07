import { type DoorGate, type DoorZoneSubject, firstDenial } from "#src/sim/door/door-gates.ts";
import type { SimMap } from "#src/sim/map.ts";
import type { EntryVerdict, StandContext } from "#src/sim/movement.ts";

export interface PathContext extends StandContext {
  widthPx: number;
  heightPx: number;
}

export interface PathContextInput<S extends DoorZoneSubject> {
  map: SimMap;
  gates: readonly DoorGate<S>[];
  subject: S;
  entry: (zoneId: string) => EntryVerdict;
  now: number;
}

export function pathContext<S extends DoorZoneSubject>(input: PathContextInput<S>): PathContext {
  const { map, gates, subject, entry, now } = input;
  const passable = new Map<string, boolean>();
  for (const door of map.doors)
    passable.set(
      door.doorKey,
      door.trigger === "press"
        ? map.isDoorOpen(door.doorKey)
        : firstDenial(gates, door, subject, { map: { areas: map.areas }, now }).open,
    );
  const doorOpen = (doorKey: string) => passable.get(doorKey) ?? false;
  return {
    map: {
      isBlockedTile: (tx, ty) => map.isBlockedTile(tx, ty),
      zoneIdAt: (tx, ty) => map.zoneIdAt(tx, ty),
      overlapsObstacle: (box) => map.overlapsObstacle(box, doorOpen),
    },
    currentZoneId: subject.zoneId,
    entry,
    widthPx: map.widthPx,
    heightPx: map.heightPx,
  };
}
