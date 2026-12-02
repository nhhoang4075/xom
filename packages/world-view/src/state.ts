/** What the scene reads from the world client model each frame. The scene never touches the network, the DB or React. */
import type { DIRS } from "@xom/protocol";

/** One avatar as drawn: position is the foot midpoint in world px, already interpolated for `now`. */
export interface AvatarSnapshot {
  /** Small number the world gives the avatar in this space; stable key. */
  shortId: number;
  userId: string;
  displayName: string;
  x: number;
  y: number;
  dir: (typeof DIRS)[number];
  /** The viewer's own avatar: the camera follows it. */
  isSelf: boolean;
}

/** The live state of one zone, matched with the drawn zone by `mapKey`. */
export interface ZoneSnapshot {
  mapKey: string;
  name: string;
  /** `open` or `private`. */
  privacy: string;
  locked: boolean;
}

/** Read-only view of the live world state; implemented by the web app over its `WorldModel`. */
export interface WorldViewSource {
  /** Avatars with positions interpolated for `now` (ms, same clock as the model: `performance.now()`). */
  avatars(now: number): Iterable<AvatarSnapshot>;
  zones(): Iterable<ZoneSnapshot>;
}

/** Colours of map indicators (CSS colour strings), taken from the design tokens by the caller. */
export interface WorldColors {
  /** Text of zone labels that have no other state. */
  text: string;
  /** Open zone outline and label. */
  zone: string;
  /** Locked zone. */
  zoneLocked: string;
  /** Private zone. */
  zonePrivate: string;
  /** Tint of areas that are not unlocked yet. */
  area: string;
  /** Outline of the viewer's own avatar. */
  self: string;
}
