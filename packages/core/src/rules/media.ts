import type { ZONE_MODES } from "@xom/protocol/enums";

export type ZoneModeName = (typeof ZONE_MODES)[number];

export const MEDIA_TOKEN_TTL_SECONDS = 600;

export const CAMERA_BACKGROUND_MIN_FPS = 24;
export const CAMERA_BACKGROUND_WINDOW_MS = 5_000;

export function isCameraBackgroundTooSlow(frames: number, elapsedMs: number): boolean {
  if (elapsedMs < CAMERA_BACKGROUND_WINDOW_MS) return false;
  return (frames * 1000) / elapsedMs < CAMERA_BACKGROUND_MIN_FPS;
}

export function mediaRevokeCutoffMs(atMs: number): number {
  return (Math.floor(atMs / 1000) + 1) * 1000;
}

export function canPublishInZone(mode: ZoneModeName, onStage: boolean): boolean {
  if (mode === "quiet") return false;
  if (mode === "stage") return onStage;
  return true;
}
