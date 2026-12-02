import { type PlacedShape, shapeBounds } from "../packages/core/src/sim/shapes.ts";

export interface BindingRect {
  tx: number;
  ty: number;
  tw: number;
  th: number;
}

export interface BindingZone {
  mapKey: string;
  rect: BindingRect;
}

export interface BindingArea {
  areaKey: string;
  gates: readonly BindingRect[];
}

export interface BindingDoor {
  doorKey: string;
  trigger: PlacedShape | undefined;
}

export interface DoorBindingResult {
  doorKey: string;
  areaKey: string | null;
  zoneKey: string | null;
}

const TILE_PX = 32;

const rectContains = (r: BindingRect, x: number, y: number) =>
  x >= r.tx * TILE_PX && x < (r.tx + r.tw) * TILE_PX && y >= r.ty * TILE_PX && y < (r.ty + r.th) * TILE_PX;

const distanceToRect = (r: BindingRect, x: number, y: number) => {
  const left = r.tx * TILE_PX;
  const top = r.ty * TILE_PX;
  const dx = Math.max(left - x, 0, x - (left + r.tw * TILE_PX));
  const dy = Math.max(top - y, 0, y - (top + r.th * TILE_PX));
  return Math.hypot(dx, dy);
};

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
      (a) => !containing.includes(a) && a.gates.some((g) => distanceToRect(g, cx, cy) <= reach),
    );
    if (containing.length === 0 && nearMiss.length > 0)
      throw new Error(
        `door ${doorKey}: no area gate contains its trigger centre, but the gate of ${nearMiss.map((a) => a.areaKey).join(", ")} lies within its reach (${reach}px); move the gate or the trigger`,
      );

    const near = zones.filter((z) => distanceToRect(z.rect, cx, cy) <= reach);
    if (near.length > 1)
      throw new Error(
        `door ${doorKey}: ${near.length} zones lie within the reach of its trigger (${near.map((z) => z.mapKey).join(", ")}); the binding is ambiguous`,
      );

    return { doorKey, areaKey: containing[0]?.areaKey ?? null, zoneKey: near[0]?.mapKey ?? null };
  });
}
