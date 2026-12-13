import type { DIRS, Look } from "@xom/protocol";

export interface AvatarBubble {
  text: string;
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
  zoneId: string | null;
  bubble: AvatarBubble | null;
}

export interface ZoneSnapshot {
  mapKey: string;
  name: string;
  privacy: string;
  locked: boolean;
}

export interface RadioSnapshot {
  tx: number;
  ty: number;
  playing: boolean;
}

export interface WorldViewSource {
  avatars(now: number): Iterable<AvatarSnapshot>;
  zones(): Iterable<ZoneSnapshot>;
  doorOpen(doorKey: string): boolean;
  radio(): RadioSnapshot | null;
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
  presence: PresenceColors;
}

export interface ViewRect {
  x: number;
  y: number;
  width: number;
  height: number;
}
