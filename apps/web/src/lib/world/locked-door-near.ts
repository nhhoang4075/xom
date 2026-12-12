import { GROUND_ELEVATION, type MapDoor, type PlacedShape, pointInShape } from "@xom/core/sim";

const feetOf = (x: number, y: number) => ({ x, y: y - 1 });

export type LockedDoorNear = { doorKey: string; zoneKey: string };

export function lockedDoorNear(
  doors: readonly MapDoor[],
  x: number,
  y: number,
  elevation: number,
  isZoneLocked: (zoneKey: string) => boolean,
  selfZoneKey: string | null,
): LockedDoorNear | null {
  const feet = feetOf(x, y);
  for (const door of doors) {
    if (door.zoneKey === null || door.zoneKey !== selfZoneKey) continue;
    if ((door.elevation ?? GROUND_ELEVATION) !== elevation) continue;
    if (!isZoneLocked(door.zoneKey)) continue;
    const inside = door.triggers.some((shape: PlacedShape) => pointInShape(shape, feet.x, feet.y));
    if (inside) return { doorKey: door.doorKey, zoneKey: door.zoneKey };
  }
  return null;
}
