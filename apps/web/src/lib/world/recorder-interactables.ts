import type { MapInteractable } from "@xom/core/sim";
import { TILE_PX } from "@xom/core/sim/map";
import { placeShapes } from "@xom/core/sim/shapes";
import type { SpaceItem } from "@xom/protocol";

const REACH = [{ type: "circle", x: 16, y: 22, r: 56 }] as const;

export function recorderInteractables(item: SpaceItem): MapInteractable[] {
  if (item.function !== "recorder" || item.tx === null || item.ty === null) return [];
  return [
    {
      interactableKey: item.spaceItemId,
      function: "recorder",
      spaceItemId: item.spaceItemId,
      shapes: placeShapes(REACH, { x: item.tx * TILE_PX, y: (item.ty + 1) * TILE_PX }),
    },
  ];
}
