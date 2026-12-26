import type { ACTIVITIES } from "@xom/protocol/enums";
import type { ZoomLevel } from "#src/camera/zoom.ts";

export type AvatarActivity = (typeof ACTIVITIES)[number];

export const FOCUS_ICON_LIFT_PX = 4;
export const FOCUS_ICON_ABOVE_NAME_PX = 24;
export const FOCUS_ICON_ABOVE_REC_PX = 48;

export function focusIconVisible(
  level: ZoomLevel,
  presence: string,
  activity: AvatarActivity | null,
): boolean {
  return level !== "far" && presence !== "offline" && activity === "focusing";
}

export function focusIconLift(nameShown: boolean, recShown: boolean): number {
  if (recShown) return FOCUS_ICON_ABOVE_REC_PX;
  return nameShown ? FOCUS_ICON_ABOVE_NAME_PX : FOCUS_ICON_LIFT_PX;
}
