import type { ACTIVITIES } from "@xom/protocol/enums";
import type { ZoomLevel } from "#src/camera/zoom.ts";

export type AvatarActivity = (typeof ACTIVITIES)[number];

export function focusIconVisible(
  level: ZoomLevel,
  presence: string,
  activity: AvatarActivity | null,
): boolean {
  return level !== "far" && presence !== "offline" && activity === "focusing";
}
