import { PROTOCOL_VERSION } from "@xom/protocol/realtime";
import { recorderStates } from "#src/sim/recorder/recorder-types.ts";
import { meetupSeenBy } from "#src/sim/zone/zone-meetup.ts";
import { zoneRhythmDto } from "#src/sim/zone/zone-rhythm.ts";
import type { Avatar, Msg, SimState } from "./sim-types.ts";

export type SnapshotState = Pick<
  SimState,
  | "spaceId"
  | "tickNo"
  | "map"
  | "avatars"
  | "zones"
  | "zoneRhythms"
  | "recordings"
  | "spaceLevel"
  | "spaceItems"
  | "activeMeetups"
>;

export function buildSnapshot(
  state: SnapshotState,
  userId: string,
  now: number,
  resumed = false,
): Msg<"space:snapshot"> {
  const me = state.avatars.get(userId);
  if (!me) throw new Error(`snapshot: ${userId} is not in the space`);
  const recorders = recorderStates(state);
  return {
    type: "space:snapshot",
    spaceId: state.spaceId,
    tick: state.tickNo,
    t: now,
    protocolVersion: PROTOCOL_VERSION,
    self: {
      userId,
      shortId: me.shortId,
      role: me.role,
      resumed,
      focusSession: me.focusSession,
    },
    spaceLevel: state.spaceLevel,
    avatars: [...state.avatars.values()].map((a) => toAvatarDto(a)),
    zones: [...state.zones.values()].map((z) => ({
      zoneId: z.zoneId,
      mapKey: z.mapKey,
      name: z.name,
      privacy: z.privacy,
      mode: z.mode,
      locked: z.locked,
      lockedBy: z.lockedBy,
      zoneRhythm: zoneRhythmDto(state, z.zoneId),
      activeMeetupId: state.activeMeetups.find((m) => m.meetup.zoneId === z.zoneId)?.meetup.meetupId ?? null,
    })),
    areas: state.map.areas.map((a) => ({
      areaKey: a.areaKey,
      state: a.unlocked ? ("unlocked" as const) : ("locked" as const),
    })),
    spaceItems: [...state.spaceItems],
    activeMeetups: state.activeMeetups.map((m) => meetupSeenBy(m, me)),
    zoneAccess: [...me.zoneAccess],
    ...(recorders.length > 0 ? { recorders } : {}),
  };
}

export function toAvatarDto(a: Avatar): Msg<"avatar:joined">["avatar"] {
  return {
    userId: a.userId,
    shortId: a.shortId,
    handle: a.handle,
    displayName: a.displayName,
    look: a.look,
    x: Math.max(0, Math.round(a.x)),
    y: Math.max(0, Math.round(a.y)),
    elevation: a.elevation,
    dir: a.dir,
    moving: a.moving,
    presence: { ...a.presence },
    zoneId: a.zoneId,
    publishing: a.publishing,
    human: !a.npc,
  };
}
