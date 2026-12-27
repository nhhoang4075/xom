import type { MapDoor } from "@xom/core/sim";
import { TILE_PX } from "@xom/protocol/enums";
import { ART_SCALE, type RenderMap } from "#src/maps/render-map.ts";

const SIGNED_ZONES: ReadonlySet<string> = new Set(["meeting-a", "meeting-b"]);

export interface LockSignPoint {
  mapKey: string;
  x: number;
  y: number;
  floor: number;
}

export function lockSignPoints(
  map: Pick<RenderMap, "items" | "itemKinds">,
  doors: readonly Pick<MapDoor, "doorKey" | "zoneKey">[],
): LockSignPoint[] {
  const frames = new Map(map.itemKinds.map((kind) => [kind.key, kind.frame]));
  return doors.flatMap(({ doorKey, zoneKey }) => {
    if (zoneKey === null || !SIGNED_ZONES.has(zoneKey)) return [];
    const door = map.items.find((item) => item.doorKey === doorKey);
    const frame = door && frames.get(door.key);
    if (!door || !frame) return [];
    const x = door.x + frame.w * ART_SCALE + TILE_PX * 1.5;
    return [{ mapKey: zoneKey, x, y: door.y - TILE_PX * 1.25, floor: door.y }];
  });
}
