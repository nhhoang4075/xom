import type { DIRS } from "@xom/protocol";

export interface AvatarSnapshot {
  shortId: number;
  userId: string;
  displayName: string;
  x: number;
  y: number;
  dir: (typeof DIRS)[number];
  isSelf: boolean;
}

export interface ZoneSnapshot {
  mapKey: string;
  name: string;
  privacy: string;
  locked: boolean;
}

export interface WorldViewSource {
  avatars(now: number): Iterable<AvatarSnapshot>;
  zones(): Iterable<ZoneSnapshot>;
}

export interface WorldColors {
  text: string;
  zone: string;
  zoneLocked: string;
  zonePrivate: string;
  area: string;
  self: string;
}
