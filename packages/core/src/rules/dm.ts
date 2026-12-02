import type { DM_AUDIENCES } from "@xom/protocol/enums";

export type DmAudience = (typeof DM_AUDIENCES)[number];

export const DEFAULT_DM_AUDIENCE: DmAudience = "shared_spaces";

export type DmDecision = "ok" | "forbidden";

export interface DmFacts {
  dmFrom: string;
  sharesSpace: boolean;
  recipientFollowsSender: boolean;
}

export function decideDm(f: DmFacts): DmDecision {
  switch (f.dmFrom) {
    case "everyone":
      return "ok";
    case "shared_spaces":
      return f.sharesSpace ? "ok" : "forbidden";
    case "following":
      return f.recipientFollowsSender ? "ok" : "forbidden";
    default:
      return "forbidden";
  }
}
