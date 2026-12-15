import type { MediaAvatarPlace, MediaWorldSource } from "#src/lib/media/types.ts";
import type { WorldModel } from "#src/lib/world/model.ts";

export function mediaWorldSource(
  model: WorldModel,
  now: () => number = () => performance.now(),
): MediaWorldSource {
  return {
    selfZoneId: () => model.selfZoneId,
    selfPosition: () => (model.self ? model.positionOf(model.self, now()) : null),
    positionOf: (userId) => {
      if (model.npc?.userId === userId) return null;
      const avatar = model.byUser(userId);
      return avatar ? model.positionOf(avatar, now()) : null;
    },
    displayOf: (userId) => {
      if (model.npc?.userId === userId) return null;
      const avatar = model.byUser(userId);
      return avatar ? { displayName: avatar.displayName, handle: avatar.handle } : null;
    },
    otherAvatars: () => {
      const at = now();
      const out: MediaAvatarPlace[] = [];
      for (const avatar of model.avatars.values()) {
        if (avatar.userId === model.selfUserId || avatar.userId === model.npc?.userId) continue;
        out.push({ zoneId: avatar.zoneId, publishing: avatar.publishing, ...model.positionOf(avatar, at) });
      }
      return out;
    },
    zoneRecording: (zoneId) => {
      for (const recorder of model.recorders.values()) if (recorder.zoneId === zoneId) return true;
      return false;
    },
  };
}
