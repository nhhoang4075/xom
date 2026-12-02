/** Adapts the {@link WorldModel} to the read-only state the Phaser world view draws. Pure: no DOM, no React. */
import type { AvatarBubble, WorldViewSource } from "@xom/world-view";
import type { BubbleView, WorldModel } from "#src/lib/world/model.ts";

const bubbleOf = (bubble: BubbleView | undefined): AvatarBubble | null =>
  bubble ? { text: bubble.text, at: bubble.at } : null;

/** A {@link WorldViewSource} over `model`. Positions are predicted (own avatar) or interpolated (others) for the frame time `now` (`performance.now()`). */
export function worldViewSource(model: WorldModel): WorldViewSource {
  return {
    doorOpen: (doorKey) => model.isDoorOpen(doorKey),
    avatars: (now) => {
      model.advance(now);
      return [...model.avatars.values()].map((a) => {
        const { x, y } = model.positionOf(a, now);
        return {
          shortId: a.shortId,
          userId: a.userId,
          displayName: a.displayName,
          x,
          y,
          dir: a.dir,
          isSelf: a.shortId === model.selfShortId,
          look: a.look,
          walking: a.moving,
          presence: a.presence,
          zoneId: a.zoneId,
          bubble: bubbleOf(model.bubbles.get(a.userId)),
        };
      });
    },
    zones: () =>
      [...model.zones.values()].map((z) => ({
        mapKey: z.mapKey,
        name: z.name,
        privacy: z.privacy,
        locked: z.locked,
      })),
  };
}
