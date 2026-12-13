import { EMOTE_KEYS } from "@xom/core/rules/emote";
import type { EmoteKey } from "@xom/world-view/emote";

const EMOTE_LABELS: Readonly<Record<EmoteKey, string>> = {
  wave: "Vẫy tay",
  heart: "Trái tim",
  laugh: "Cười lớn",
  thumbs_up: "Thích",
  thumbs_down: "Không thích",
  party: "Ăn mừng",
};

export interface EmoteOption {
  key: EmoteKey;
  label: string;
}

export const EMOTE_OPTIONS: readonly EmoteOption[] = EMOTE_KEYS.map((key) => ({
  key,
  label: EMOTE_LABELS[key],
}));

export function emoteImageUrl(emoteKey: string): string {
  return `/emotes/${emoteKey}.png`;
}
