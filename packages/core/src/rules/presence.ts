import type { PRESENCE_AUDIENCES } from "@xom/protocol/enums";

export type PresenceAudience = (typeof PRESENCE_AUDIENCES)[number];

export const DEFAULT_PRESENCE_AUDIENCE: PresenceAudience = "friends";

export interface PresenceFacts {
  visibleTo: string;
  isFriend: boolean;
  sharesSpace: boolean;
}

export function canSeePresence(f: PresenceFacts): boolean {
  switch (f.visibleTo) {
    case "everyone":
      return true;
    case "friends":
      return f.isFriend;
    case "shared_spaces":
      return f.sharesSpace;
    default:
      return false;
  }
}

export function canSeePresenceSpaceName(f: { visibility: string; viewerIsMember: boolean }): boolean {
  return f.viewerIsMember || f.visibility !== "private";
}
