import type { DIRS } from "@xom/protocol/enums";

type Dir = (typeof DIRS)[number];

export type SpaceItemGroup = "sorted" | "wall-decor" | "floor-decor";

export interface SpaceItemArt {
  itemKey: string;
  frame: { w: number; h: number };
  columns: number;
  dirs: readonly Dir[];
  restFrame: number;
  active?: { firstFrame: number; frames: number; frameMs: number };
  offsetPx: number;
  liftPx: number;
  group: SpaceItemGroup;
  sortOffsetPx: number;
  layer: number;
  shadow?: { w: number; h: number };
  onFurniture?: { liftPx: number; sortOffsetPx: number; layer: number };
}

const FLOOR_SORT_PX = 28;

const base = {
  columns: 1,
  dirs: ["down"],
  restFrame: 0,
  offsetPx: 0,
  liftPx: 0,
  layer: 0,
} as const;

function floorItem(
  itemKey: string,
  frame: SpaceItemArt["frame"],
  shadow: { w: number; h: number },
  rest: Partial<SpaceItemArt> = {},
): SpaceItemArt {
  return { ...base, itemKey, frame, group: "sorted", sortOffsetPx: FLOOR_SORT_PX, shadow, ...rest };
}

function wallItem(itemKey: string, frame: SpaceItemArt["frame"], liftPx = 32): SpaceItemArt {
  return { ...base, itemKey, frame, group: "wall-decor", sortOffsetPx: 0, liftPx };
}

export const SPACE_ITEM_ART: readonly SpaceItemArt[] = [
  floorItem(
    "radio",
    { w: 16, h: 16 },
    { w: 26, h: 6 },
    {
      columns: 9,
      active: { firstFrame: 1, frames: 8, frameMs: 125 },
      onFurniture: { liftPx: 10, sortOffsetPx: 40, layer: 1 },
    },
  ),
  floorItem("sofa", { w: 32, h: 32 }, { w: 60, h: 10 }, { dirs: ["down", "up"] }),
  floorItem("bench", { w: 32, h: 16 }, { w: 60, h: 8 }, { dirs: ["down", "up"] }),
  floorItem("potted_plant", { w: 16, h: 32 }, { w: 24, h: 6 }),
  floorItem("big_plant", { w: 32, h: 48 }, { w: 30, h: 8 }, { offsetPx: -16 }),
  floorItem("floor_lamp", { w: 16, h: 32 }, { w: 22, h: 6 }, { columns: 2, restFrame: 1 }),
  floorItem("mascot_cat", { w: 16, h: 16 }, { w: 24, h: 6 }),
  { ...base, itemKey: "rug", frame: { w: 32, h: 32 }, group: "floor-decor", sortOffsetPx: 0 },
  wallItem("whiteboard", { w: 32, h: 32 }),
  wallItem("note_board", { w: 16, h: 32 }),
  wallItem("fame_board", { w: 32, h: 32 }),
  wallItem("projector", { w: 48, h: 48 }, 0),
  wallItem("wall_clock", { w: 16, h: 16 }),
  wallItem("painting", { w: 16, h: 16 }),
];

export const spaceItemArtOf = (itemKey: string): SpaceItemArt | undefined =>
  SPACE_ITEM_ART.find((art) => art.itemKey === itemKey);

export const spaceItemTextureKey = (itemKey: string): string => `space-item-${itemKey}`;

export const spaceItemSheetPath = (itemKey: string): string => `art/${itemKey}.png`;

export function standingArt(art: SpaceItemArt, builtin: boolean): SpaceItemArt {
  if (!builtin || !art.onFurniture) return art;
  const { shadow: _, ...rest } = art;
  return { ...rest, ...art.onFurniture };
}

export function spaceItemRow(art: SpaceItemArt, dir: Dir): number {
  return Math.max(0, art.dirs.indexOf(dir));
}

export function spaceItemFrame(art: SpaceItemArt, active: boolean, now: number, dir: Dir = "down"): number {
  const row = spaceItemRow(art, dir) * art.columns;
  if (!active || !art.active) return row + art.restFrame;
  const { firstFrame, frames, frameMs } = art.active;
  return row + firstFrame + (Math.floor(now / frameMs) % frames);
}
