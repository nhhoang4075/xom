import { REACTION_CHOICES } from "#src/lib/feed.ts";
import { emoteImageUrl } from "#src/lib/world/emote-art.ts";

export function ReactionIcon({ emoji }: { emoji: string }) {
  const choice = REACTION_CHOICES.find((entry) => entry.emoji === emoji);
  if (!choice) return <span aria-hidden="true">{emoji}</span>;
  return <img src={emoteImageUrl(choice.key)} alt="" width={20} height={20} />;
}
