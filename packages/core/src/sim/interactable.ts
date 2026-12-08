import type { ITEM_FUNCTIONS } from "@xom/protocol/enums";
import { type PlacedShape, pointInShape, shapeBounds } from "#src/sim/shapes.ts";

type ItemFunctionName = (typeof ITEM_FUNCTIONS)[number];

export type InteractableFunction = Extract<ItemFunctionName, "whiteboard" | "recorder" | "shelf">;

export interface MapInteractable {
  interactableKey: string;
  function: InteractableFunction;
  shapes: readonly PlacedShape[];
}

export interface NearbyInteractable {
  interactable: MapInteractable;
  distancePx: number;
}

export const MAX_NEARBY_INTERACTABLES = 3;

const feetOf = (x: number, y: number) => ({ x, y: y - 1 });

export function nearbyInteractables(
  interactables: readonly MapInteractable[],
  x: number,
  y: number,
  limit = MAX_NEARBY_INTERACTABLES,
): NearbyInteractable[] {
  const feet = feetOf(x, y);
  const found: NearbyInteractable[] = [];
  for (const interactable of interactables) {
    let best = Number.POSITIVE_INFINITY;
    for (const shape of interactable.shapes) {
      if (!pointInShape(shape, feet.x, feet.y)) continue;
      const b = shapeBounds(shape);
      best = Math.min(best, Math.hypot((b.left + b.right) / 2 - feet.x, (b.top + b.bottom) / 2 - feet.y));
    }
    if (best !== Number.POSITIVE_INFINITY) found.push({ interactable, distancePx: best });
  }
  found.sort(
    (a, b) =>
      a.distancePx - b.distancePx ||
      a.interactable.interactableKey.localeCompare(b.interactable.interactableKey),
  );
  return found.slice(0, limit);
}
