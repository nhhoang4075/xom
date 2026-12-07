import type { ZONE_MODES } from "@xom/protocol/enums";

export type ZoneModeName = (typeof ZONE_MODES)[number];

export const MEDIA_TOKEN_TTL_SECONDS = 3600;

export function canPublishInZone(mode: ZoneModeName, onStage: boolean): boolean {
  if (mode === "quiet") return false;
  if (mode === "stage") return onStage;
  return true;
}
