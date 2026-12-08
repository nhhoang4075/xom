import { type DoorGate, type DoorZoneSubject, firstDenial } from "#src/sim/door/door-gates.ts";
import { elevationOf, type SimMap } from "#src/sim/map.ts";
import type { EntryVerdict, StandContext } from "#src/sim/movement.ts";
import { trackStandState } from "./stand-cache.ts";

export interface PathContext extends StandContext {
  widthPx: number;
  heightPx: number;
  elevation?: number;
  elevations?: readonly number[];
  topElevationAt?: (x: number, y: number) => number;
  admitting?: (zoneId: string) => PathContext;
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
  const build = (admitted: string | null): PathContext => {
    const admittedKey = map.zones.find((z) => z.zoneId === admitted)?.mapKey;
    const throughDoors = new Set(
      map.doors.filter((d) => admittedKey !== undefined && d.zoneKey === admittedKey).map((d) => d.doorKey),
    );
    const doorOpen = (doorKey: string) => throughDoors.has(doorKey) || (passable.get(doorKey) ?? false);
    const context: PathContext = {
      map: {
        isBlockedTile: (tx, ty, level) => map.isBlockedTile(tx, ty, level),
        zoneIdAt: (tx, ty) => map.zoneIdAt(tx, ty),
        overlapsObstacle: (box, _open, level) => map.overlapsObstacle(box, doorOpen, level),
        onSurface: (box, level) => map.onSurface(box, level),
        stairs: map.stairs,
      },
      currentZoneId: subject.zoneId,
      entry: (zoneId) => (zoneId === admitted ? { allow: true } : entry(zoneId)),
      widthPx: map.widthPx,
      heightPx: map.heightPx,
      elevation: elevationOf(subject),
      elevations: map.elevations,
      topElevationAt: (x, y) => map.topElevationAt(x, y),
      admitting: build,
    };
    trackStandState(context, map, doorOpen);
    return context;
  };
  return build(null);
}
