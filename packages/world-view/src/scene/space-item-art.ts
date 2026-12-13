export interface SpaceItemArt {
  itemKey: string;
  artPx: number;
  restFrame: number;
  active: { firstFrame: number; frames: number; frameMs: number };
  liftPx: number;
  sortOffsetPx: number;
  layer: number;
}

export const SPACE_ITEM_ART: readonly SpaceItemArt[] = [
  {
    itemKey: "radio",
    artPx: 16,
    restFrame: 0,
    active: { firstFrame: 1, frames: 8, frameMs: 125 },
    liftPx: 10,
    sortOffsetPx: 40,
    layer: 1,
  },
];

export const spaceItemArtOf = (itemKey: string): SpaceItemArt | undefined =>
  SPACE_ITEM_ART.find((art) => art.itemKey === itemKey);

export const spaceItemTextureKey = (itemKey: string): string => `space-item-${itemKey}`;

export const spaceItemSheetPath = (itemKey: string): string => `art/${itemKey}.png`;

export function spaceItemFrame(art: SpaceItemArt, active: boolean, now: number): number {
  if (!active) return art.restFrame;
  const { firstFrame, frames, frameMs } = art.active;
  return firstFrame + (Math.floor(now / frameMs) % frames);
}
