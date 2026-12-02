import {
  distanceToTileRectPx,
  type MapAreaData,
  type MapDoor,
  type MapZoneData,
  TILE_PX,
  type TileRect,
} from "@xom/core/sim/map";
import { type PlacedShape, shapeBounds } from "@xom/core/sim/shapes";

type BindingZone = Pick<MapZoneData, "mapKey" | "rect">;

type BindingArea = Pick<MapAreaData, "areaKey" | "gates">;

export interface BindingDoor {
  doorKey: string;
  trigger: PlacedShape | undefined;
}

type DoorBindingResult = Pick<MapDoor, "doorKey" | "areaKey" | "zoneKey">;

const rectContains = (r: TileRect, x: number, y: number) =>
  x >= r.tx * TILE_PX && x < (r.tx + r.tw) * TILE_PX && y >= r.ty * TILE_PX && y < (r.ty + r.th) * TILE_PX;

export function deriveDoorBindings(
  doors: readonly BindingDoor[],
  areas: readonly BindingArea[],
  zones: readonly BindingZone[],
): DoorBindingResult[] {
  return doors.map(({ doorKey, trigger }) => {
    if (!trigger) return { doorKey, areaKey: null, zoneKey: null };
    const b = shapeBounds(trigger);
    const cx = (b.left + b.right) / 2;
    const cy = (b.top + b.bottom) / 2;
    const reach = Math.max(b.right - b.left, b.bottom - b.top) / 2;

    const containing = areas.filter((a) => a.gates.some((g) => rectContains(g, cx, cy)));
    if (containing.length > 1)
      throw new Error(
        `door ${doorKey}: ${containing.length} areas have a gate containing its trigger centre (${containing.map((a) => a.areaKey).join(", ")}); the binding is ambiguous`,
      );
    const nearMiss = areas.filter(
      (a) => !containing.includes(a) && a.gates.some((g) => distanceToTileRectPx(g, cx, cy) <= reach),
    );
    if (containing.length === 0 && nearMiss.length > 0)
      throw new Error(
        `door ${doorKey}: no area gate contains its trigger centre, but the gate of ${nearMiss.map((a) => a.areaKey).join(", ")} lies within its reach (${reach}px); move the gate or the trigger`,
      );

    const near = zones.filter((z) => distanceToTileRectPx(z.rect, cx, cy) <= reach);
    if (near.length > 1)
      throw new Error(
        `door ${doorKey}: ${near.length} zones lie within the reach of its trigger (${near.map((z) => z.mapKey).join(", ")}); the binding is ambiguous`,
      );

    return { doorKey, areaKey: containing[0]?.areaKey ?? null, zoneKey: near[0]?.mapKey ?? null };
  });
}
