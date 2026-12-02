/** Adapts the {@link WorldModel} to the read-only state the Phaser world view draws. Pure: no DOM, no React. */
import type { WorldViewSource } from "@xom/world-view";
import { positionAt, type WorldModel } from "#src/lib/world/model.ts";

/** A {@link WorldViewSource} over `model`. Positions are interpolated for the frame time `now` (`performance.now()`). */
export function worldViewSource(model: WorldModel): WorldViewSource {
  return {
    avatars: (now) =>
      [...model.avatars.values()].map((a) => {
        const { x, y } = positionAt(a, now);
        return {
          shortId: a.shortId,
          userId: a.userId,
          displayName: a.displayName,
          x,
          y,
          dir: a.dir,
          isSelf: a.shortId === model.selfShortId,
        };
      }),
    zones: () =>
      [...model.zones.values()].map((z) => ({
        mapKey: z.mapKey,
        name: z.name,
        privacy: z.privacy,
        locked: z.locked,
      })),
  };
}
