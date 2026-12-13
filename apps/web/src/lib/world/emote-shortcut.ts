import { EMOTE_KEYS } from "@xom/core/rules/emote";

export function emoteKeyForCode(code: string): (typeof EMOTE_KEYS)[number] | undefined {
  const match = /^Digit([1-6])$/.exec(code);
  if (!match?.[1]) return undefined;
  return EMOTE_KEYS[Number(match[1]) - 1];
}
