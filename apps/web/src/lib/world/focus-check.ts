import type { FocusSessionBrief, ServerMessage } from "@xom/protocol";

export type FocusCheck = Extract<ServerMessage, { type: "focus:check" }>;

export function pendingFocusCheck(current: FocusCheck | null, next: FocusCheck): FocusCheck {
  if (current?.checkId === next.checkId || (current && current.t > next.t)) return current;
  return next;
}

export function focusCheckAfterRefresh(
  current: FocusCheck | null,
  previous: FocusSessionBrief | null,
  next: FocusSessionBrief,
  refreshedAt: number,
): FocusCheck | null {
  if (!current || current.focusSessionId !== next.focusSessionId) return null;
  if (refreshedAt < current.t) return current;
  if (next.nextCheckAt > current.deadline) return null;
  const sameRhythm =
    previous?.focusSessionId === next.focusSessionId &&
    previous.rhythm === next.rhythm &&
    previous.zoneRhythmZoneId === next.zoneRhythmZoneId;
  return sameRhythm ? null : current;
}
