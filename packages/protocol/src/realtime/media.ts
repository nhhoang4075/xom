import { Id } from "#src/primitives.ts";
import { defineMessage } from "./define.ts";

export const MediaMuteMember = defineMessage(
  "media:mute_member",
  { userId: Id },
  {
    direction: "c2s",
    summary: "Ask World to mute a person's microphone in their current media room.",
    rate: { max: 2, perMs: 5_000 },
  },
);

export const MediaMuted = defineMessage(
  "media:muted",
  { byUserId: Id },
  {
    direction: "s2c",
    summary: "World muted this person's microphone at the request of byUserId; they can turn it on again.",
    audience: "the muted person",
  },
);
