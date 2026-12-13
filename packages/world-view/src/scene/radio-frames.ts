import { ART_SCALE } from "#src/maps/render-map.ts";

export const RADIO_FRAME_PX = 16 * ART_SCALE;
export const RADIO_MUSIC_FRAMES = 8;
export const RADIO_FRAME_MS = 125;
export const RADIO_TABLE_LIFT_PX = 42;

export function radioFrame(playing: boolean, now: number): number {
  if (!playing) return 0;
  return 1 + (Math.floor(now / RADIO_FRAME_MS) % RADIO_MUSIC_FRAMES);
}
