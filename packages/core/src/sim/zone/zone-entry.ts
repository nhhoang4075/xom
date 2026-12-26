import { canEnterRecording } from "#src/rules/recorder.ts";
import { decideZoneEntry } from "#src/rules/zone.ts";
import { canStand, type EntryVerdict, type StandContext } from "#src/sim/movement.ts";
import type { SimState, Subject } from "#src/sim/space/sim-types.ts";
import { liveReservation } from "#src/sim/zone/zone-meetup.ts";

export type ZoneEntryState = Pick<SimState, "map" | "zones" | "recordings" | "reservations">;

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
  const meetup = av.zoneId === zoneId ? undefined : liveReservation(state, zoneId, now);
  const d = decideZoneEntry({
    role: av.role,
    privacy: z.privacy,
    hasZoneAccess: av.zoneAccess.has(zoneId),
    locked: z.locked,
    admitted: av.zoneId !== zoneId && hasPass(av, zoneId, now),
    liveInvitedOnlyMeetup: meetup?.inviteOnly ?? false,
    isLiveMeetupInvitee: meetup?.allowedUserIds.has(av.userId) ?? false,
  });
  if (!d.allow || av.zoneId === zoneId) return d;
  for (const rec of state.recordings.values())
    if (rec.zoneId === zoneId && !canEnterRecording(rec.phase === "pending", rec.answers.get(av.userId)))
      return { allow: false as const, reason: "recording" as const, canKnock: false };
  return d;
}

export function hasPass(av: Subject, zoneId: string, now: number): boolean {
  const until = av.passes.get(zoneId);
  return until !== undefined && now < until;
}
