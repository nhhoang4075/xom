import type { MapInteractable } from "@xom/core/sim";
import { TILE_PX } from "@xom/core/sim/map";
import { placeShapes } from "@xom/core/sim/shapes";
import type { SpaceItem } from "@xom/protocol";

const REACH = {
  recorder: [{ type: "circle", x: 16, y: 22, r: 56 }],
  note_board: [{ type: "rect", x: -24, y: -68, w: 112, h: 96 }],
} as const;

export function spaceItemInteractables(item: SpaceItem): MapInteractable[] {
  if (item.function !== "recorder" && item.function !== "note_board") return [];
  if (item.tx === null || item.ty === null) return [];
  return [
    {
      interactableKey: item.spaceItemId,
      function: item.function,
      spaceItemId: item.spaceItemId,
      shapes: placeShapes(REACH[item.function], { x: item.tx * TILE_PX, y: (item.ty + 1) * TILE_PX }),
    },
  ];
}
