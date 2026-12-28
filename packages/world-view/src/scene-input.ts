import type { PlacedShape } from "@xom/core/sim";
import type { DIRS, Look } from "@xom/protocol";
import type { AvatarActivity } from "#src/avatar/focus-icon.ts";

export interface AvatarBubble {
  text: string;
  at: number;
}

export interface AvatarEmote {
  key: string;
  at: number;
}

export interface AvatarSnapshot {
  shortId: number;
  userId: string;
  displayName: string;
  x: number;
  y: number;
  elevation: number;
  dir: (typeof DIRS)[number];
  isSelf: boolean;
  look: Look;
  walking: boolean;
  presence: string;
  activity: AvatarActivity | null;
  zoneId: string | null;
  recording: boolean;
  bubble: AvatarBubble | null;
  emote: AvatarEmote | null;
  dimmed?: boolean;
}

export interface ZoneSnapshot {
  mapKey: string;
  name: string;
  privacy: string;
  locked: boolean;
  eventTitle: string | null;
  eventTime: string | null;
}

export interface SpaceItemSnapshot {
  id: string;
  itemKey: string;
  tx: number;
  ty: number;
  active: boolean;
  preview?: "ok" | "blocked";
  editable?: boolean;
}

export interface MapDisplaySettings {
  showChatBubbles: boolean;
}

export interface WorldViewSource {
  display(): MapDisplaySettings;
  areaUnlockedAt(): number | null;
  avatars(now: number): Iterable<AvatarSnapshot>;
  zones(): Iterable<ZoneSnapshot>;
  doorOpen(doorKey: string): boolean;
  spaceItems(): readonly SpaceItemSnapshot[];
  editing?(): boolean;
  path(): readonly { x: number; y: number }[];
  debugShapes?(): DebugShapes;
}

export interface DebugShapes {
  blocking: readonly PlacedShape[];
  triggers: readonly PlacedShape[];
}

export interface PresenceColors {
  online: string;
  away: string;
  busy: string;
  offline: string;
}

export interface WorldColors {
  zone: string;
  zoneLocked: string;
  zonePrivate: string;
  area: string;
  self: string;
  surface: string;
  focusing: string;
  event: string;
  eventText: string;
  presence: PresenceColors;
}

export interface ViewRect {
  x: number;
  y: number;
  width: number;
  height: number;
}
