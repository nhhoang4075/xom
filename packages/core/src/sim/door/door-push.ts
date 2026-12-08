import { elevationOf, type SimMap } from "#src/sim/map.ts";
import { footBox, type Intent, type StandPoint } from "#src/sim/movement.ts";

const TOUCH_PX = 1;

export type DoorPushMap = Pick<SimMap, "doors" | "zones" | "areas" | "isDoorOpen" | "isDoorClosedOn">;

export function pushedDoorZones(map: DoorPushMap, pos: StandPoint, intent: Intent): string[] {
  const ahead = [
    { x: pos.x + intent.dx * TOUCH_PX, y: pos.y },
    { x: pos.x, y: pos.y + intent.dy * TOUCH_PX },
  ].filter((p) => p.x !== pos.x || p.y !== pos.y);
  const zoneIds: string[] = [];
  for (const door of map.doors) {
    if (door.zoneKey === null || map.isDoorOpen(door.doorKey)) continue;
    if (elevationOf(door) !== elevationOf(pos)) continue;
    if (map.areas.some((a) => a.areaKey === door.areaKey && !a.unlocked)) continue;
    if (!ahead.some((p) => map.isDoorClosedOn(door.doorKey, footBox(p)))) continue;
    const zone = map.zones.find((z) => z.mapKey === door.zoneKey);
    if (zone) zoneIds.push(zone.zoneId);
  }
  return zoneIds;
}
