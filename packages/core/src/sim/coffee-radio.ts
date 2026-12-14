import type { ItemState, SpaceItem } from "@xom/protocol";
import { TILE_PX } from "./map.ts";
import { type PlacedShape, pointInShape } from "./shapes.ts";
export const COFFEE_RADIO_OBJECT_KEY = "pantry-radio";

export const COFFEE_STATION = "coffee_lofi";
export const RADIO_INTERACTION_PX = 2 * TILE_PX;

export type RadioState = Extract<ItemState, { function: "radio" }>;

export function radioState(playing: boolean, now: number, previous?: RadioState): RadioState {
  return {
    function: "radio",
    stationKey: COFFEE_STATION,
    playing,
    startedAt: playing ? (previous?.playing ? (previous.startedAt ?? now) : now) : null,
    volume: 100,
    ...(previous?.repeatMode ? { repeatMode: previous.repeatMode } : {}),
    ...(playing && previous?.playing && previous.repeatIndex !== undefined
      ? { repeatIndex: previous.repeatIndex }
      : {}),
    ...(previous?.playlistRevision ? { playlistRevision: previous.playlistRevision } : {}),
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

export const COFFEE_RADIO_HOME = { tx: 4, ty: 26 } as const;

export function coffeeRadioReaches(
  item: SpaceItem,
  avatar: { x: number; y: number; zoneId: string | null; elevation: number },
  drawn: readonly PlacedShape[],
): boolean {
  const distance = coffeeRadioDistance(item, avatar);
  if (distance === Number.POSITIVE_INFINITY) return false;
  const atHome = item.tx === COFFEE_RADIO_HOME.tx && item.ty === COFFEE_RADIO_HOME.ty;
  if (!atHome || drawn.length === 0) return distance <= RADIO_INTERACTION_PX;
  return drawn.some((shape) => pointInShape(shape, avatar.x, avatar.y - 1));
}
