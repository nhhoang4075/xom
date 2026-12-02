import type { POST_AUDIENCES } from "@xom/protocol/enums";

export type PostAudience = (typeof POST_AUDIENCES)[number];

export interface CanReadPostInput {
  viewerId: string;
  authorId: string;
  spaceId: string | null;
  audience: PostAudience;
  spaceIsPrivate: boolean;
  isMember: boolean;
  viewerFollowsAuthor: boolean;
  authorFollowsViewer: boolean;
}

export function canReadPost(input: CanReadPostInput): boolean {
  if (input.viewerId === input.authorId) return true;
  if (input.spaceId !== null) {
    if (input.audience === "public" && !input.spaceIsPrivate) return true;
    return input.isMember;
  }
  switch (input.audience) {
    case "public":
      return true;
    case "followers":
      return input.viewerFollowsAuthor;
    case "friends":
      return input.viewerFollowsAuthor && input.authorFollowsViewer;
    default:
      return false;
  }
}
