import type { ZONE_MODES } from "@xom/protocol/enums";

export type ZoneModeName = (typeof ZONE_MODES)[number];

export const MEDIA_TOKEN_TTL_SECONDS = 600;

export function mediaRevokeCutoffMs(lostAccessAtMs: number): number {
  return (Math.floor(lostAccessAtMs / 1000) + 1) * 1000;
}

export function canPublishInZone(mode: ZoneModeName, onStage: boolean): boolean {
  if (mode === "quiet") return false;
  if (mode === "stage") return onStage;
  return true;
}
