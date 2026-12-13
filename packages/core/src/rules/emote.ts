export const EMOTE_KEYS = ["wave", "heart", "laugh", "thumbs_up", "thumbs_down", "party"] as const;

const known: ReadonlySet<string> = new Set(EMOTE_KEYS);

export function isEmoteKey(key: string): boolean {
  return known.has(key);
}
