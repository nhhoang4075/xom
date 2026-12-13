import { decideZoneEntry } from "#src/rules/zone.ts";
import { canStand, type EntryVerdict, type StandContext } from "#src/sim/movement.ts";
import type { SimState, Subject } from "#src/sim/space/sim-types.ts";
import { meetupGuestOf } from "./zone-meetups.ts";

export type ZoneEntryState = Pick<SimState, "map" | "zones" | "meetupAccess">;

export function standContext(state: ZoneEntryState, av: Subject, now: number): StandContext {
  return {
    map: state.map,
    currentZoneId: av.zoneId,
    entry: (zoneId) => entryVerdict(state, av, zoneId, now),
  };
}

export function entryVerdict(state: ZoneEntryState, av: Subject, zoneId: string, now: number): EntryVerdict {
  const d = entryDecision(state, av, zoneId, now);
  if (d.allow) return { allow: true };
  return { allow: false, reason: d.reason === "meetup_invited_only" ? "reserved" : d.reason };
}

export function canStandAt(
  state: ZoneEntryState,
  av: Subject,
  x: number,
  y: number,
  now: number,
  elevation = 0,
) {
  return canStand(standContext(state, av, now), x, y, elevation);
}

export function entryDecision(state: ZoneEntryState, av: Subject, zoneId: string, now: number) {
  const z = state.zones.get(zoneId);
  if (!z) throw new Error(`unknown zone ${zoneId}`);
  const meetup = meetupGuestOf(state, zoneId, av.userId);
  return decideZoneEntry({
    role: av.role,
    privacy: z.privacy,
    hasZoneAccess: av.zoneAccess.has(zoneId),
    locked: z.locked,
    admitted: av.zoneId !== zoneId && hasPass(av, zoneId, now),
    liveInvitedOnlyMeetup: meetup.invitedOnly,
    isLiveMeetupInvitee: meetup.isGuest,
  });
}

export function hasPass(av: Subject, zoneId: string, now: number): boolean {
  const until = av.passes.get(zoneId);
  return until !== undefined && now < until;
}
