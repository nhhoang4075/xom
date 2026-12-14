import type { EMOTE_KEYS } from "@xom/core/rules/emote";

export type EmoteKey = (typeof EMOTE_KEYS)[number];

export const EMOTE_ART_KEYS: readonly EmoteKey[] = [
  "wave",
  "heart",
  "laugh",
  "thumbs_up",
  "thumbs_down",
  "party",
];

export function isEmoteArtKey(key: string): key is EmoteKey {
  return (EMOTE_ART_KEYS as readonly string[]).includes(key);
}
