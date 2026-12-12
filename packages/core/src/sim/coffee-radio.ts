import type { ItemState, SpaceItem } from "@xom/protocol";
import { TILE_PX } from "./map.ts";

export const COFFEE_RADIO = {
  templateObjectKey: "pantry-radio",
  itemKey: "radio",
  zoneKey: "pantry",
  tx: 11,
  ty: 28,
  dir: "down",
} as const;

export const COFFEE_STATION = "coffee_lofi";
export const RADIO_INTERACTION_PX = 2 * TILE_PX;
export const RADIO_AUDIBLE_PX = 8 * TILE_PX;

export type RadioState = Extract<ItemState, { function: "radio" }>;

export function radioState(playing: boolean, now: number, previous?: RadioState): RadioState {
  return {
    function: "radio",
    stationKey: COFFEE_STATION,
    playing,
    startedAt: playing ? (previous?.playing ? (previous.startedAt ?? now) : now) : null,
    volume: 100,
  };
}

export function coffeeRadioPosition(item: SpaceItem): { x: number; y: number } | null {
  return item.function === "radio" && item.builtin && !item.stored && item.tx !== null && item.ty !== null
    ? { x: (item.tx + 0.5) * TILE_PX, y: (item.ty + 0.5) * TILE_PX }
    : null;
}

export function coffeeRadioDistance(
  item: SpaceItem,
  avatar: { x: number; y: number; zoneId: string | null; elevation: number },
): number {
  const center = coffeeRadioPosition(item);
  if (!center || !item.zoneId || item.zoneId !== avatar.zoneId || avatar.elevation !== 0)
    return Number.POSITIVE_INFINITY;
  return Math.hypot(avatar.x - center.x, avatar.y - center.y);
}
