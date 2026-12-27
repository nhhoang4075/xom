import type { AvatarBubble, MapDisplaySettings, SpaceItemSnapshot, WorldViewSource } from "@xom/world-view";
import type { BubbleView, WorldModel } from "#src/lib/world/model.ts";

const bubbleOf = (bubble: BubbleView | undefined): AvatarBubble | null =>
  bubble ? { text: bubble.text, at: bubble.at } : null;

const DEFAULT_DISPLAY: MapDisplaySettings = { showChatBubbles: true, showNamesAtMidZoom: true };

const reducedMotionPreference = (): boolean => {
  if (typeof document === "undefined") return false;
  const setting = document.documentElement.dataset.motion;
  if (setting === "reduce") return true;
  return (
    setting !== "normal" &&
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
};

export function worldViewSource(
  model: WorldModel,
  display: () => MapDisplaySettings | undefined = () => undefined,
  connectionLost: () => boolean = () => false,
  reducedMotion: () => boolean = reducedMotionPreference,
): WorldViewSource {
  return {
    display: () => display() ?? DEFAULT_DISPLAY,
    reducedMotion,
    doorOpen: (doorKey) => model.isDoorOpen(doorKey),
    spaceItems: () => {
      const items = Array.from(model.placedPurchases.values()).filter(
        (item) => item.spaceItemId !== model.liftedItemId,
      );
      if (model.coffeeRadio) items.push(model.coffeeRadio);
      const ghost = model.placementPreview;
      const shown: SpaceItemSnapshot[] = items.flatMap((item) => {
        if (item.tx === null || item.ty === null) return [];
        return [
          {
            id: item.spaceItemId,
            itemKey: item.itemKey,
            tx: item.tx,
            ty: item.ty,
            editable: model.editingItems && model.placedPurchases.has(item.spaceItemId),
            active: item.state?.function === "radio" && item.state.playing,
          },
        ];
      });
      if (ghost)
        shown.push({
          id: `placement-preview-${ghost.itemKey}`,
          itemKey: ghost.itemKey,
          tx: ghost.tx,
          ty: ghost.ty,
          active: false,
          preview: ghost.valid ? "ok" : "blocked",
        });
      return shown;
    },
    editing: () => model.editingItems,
    path: () => model.autoWalk.route(),
    avatars: (now) => {
      model.advance(now);
      const npcUserIds = new Set([...model.npcs.values()].map((npc) => npc.userId));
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
          publishing: a.publishing,
          activity: a.presence.activity,
          zoneId: a.zoneId,
          recording: a.zoneId !== null && !npcUserIds.has(a.userId) && recordingZoneIds.has(a.zoneId),
          bubble: bubbleOf(model.bubbles.get(a.userId)),
          emote: model.emotes.get(a.userId) ?? null,
          dimmed: connectionLost() && a.shortId !== model.selfShortId,
        };
      });
    },
    zones: () =>
      [...model.zones.values()].map((z) => ({
        zoneId: z.zoneId,
        mapKey: z.mapKey,
        name: z.name,
        privacy: z.privacy,
        locked: z.locked,
        eventTitle: model.liveEventTitle(z.zoneId),
        eventTime: model.liveEventTime(z.zoneId),
      })),
  };
}
