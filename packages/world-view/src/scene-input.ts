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
  publishing: boolean;
  activity: AvatarActivity | null;
  zoneId: string | null;
  recording: boolean;
  bubble: AvatarBubble | null;
  emote: AvatarEmote | null;
  dimmed?: boolean;
}

export interface ZoneSnapshot {
  zoneId: string;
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
  showNamesAtMidZoom: boolean;
}

export interface WorldViewSource {
  display(): MapDisplaySettings;
  reducedMotion(): boolean;
  avatars(now: number): Iterable<AvatarSnapshot>;
  zones(): Iterable<ZoneSnapshot>;
  doorOpen(doorKey: string): boolean;
  spaceItems(): readonly SpaceItemSnapshot[];
  editing?(): boolean;
  path(): readonly { x: number; y: number }[];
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
