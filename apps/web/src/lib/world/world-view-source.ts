import type { AvatarBubble, WorldViewSource } from "@xom/world-view";
import type { BubbleView, WorldModel } from "#src/lib/world/model.ts";

const bubbleOf = (bubble: BubbleView | undefined): AvatarBubble | null =>
  bubble ? { text: bubble.text, at: bubble.at } : null;

export function worldViewSource(model: WorldModel): WorldViewSource {
  return {
    doorOpen: (doorKey) => model.isDoorOpen(doorKey),
    spaceItems: () => {
      const items = Array.from(model.placedPurchases.values());
      if (model.coffeeRadio) items.push(model.coffeeRadio);
      return items.flatMap((item) => {
        if (item.tx === null || item.ty === null) return [];
        return [
          {
            id: item.spaceItemId,
            itemKey: item.itemKey,
            tx: item.tx,
            ty: item.ty,
            active: item.state?.function === "radio" && item.state.playing,
          },
        ];
      });
    },
    path: () => model.autoWalk.route(),
    avatars: (now) => {
      model.advance(now);
      // TODO(spec/01 F-MED-11): replace the NPC check with the "real person" flag once the contract names it (issue #482).
      const npcUserId = model.npc?.userId;
      const recordingZoneIds = new Set(
        [...model.recorders.values()]
          .filter(({ recording }) => recording.status === "recording")
          .map(({ zoneId }) => zoneId),
      );
      return [...model.avatars.values()].map((a) => {
        const { x, y } = model.positionOf(a, now);
        const { dir, moving } = model.poseOf(a, now);
        return {
          shortId: a.shortId,
          userId: a.userId,
          displayName: a.displayName,
          x,
          y,
          elevation: model.elevationOf(a, now),
          dir,
          isSelf: a.shortId === model.selfShortId,
          look: a.look,
          walking: moving,
          presence: a.presence.state,
          zoneId: a.zoneId,
          recording: a.zoneId !== null && a.userId !== npcUserId && recordingZoneIds.has(a.zoneId),
          bubble: bubbleOf(model.bubbles.get(a.userId)),
          emote: model.emotes.get(a.userId) ?? null,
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
