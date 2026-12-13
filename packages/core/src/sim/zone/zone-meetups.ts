import { setActivity } from "#src/sim/avatar/avatar-presence.ts";
import { emptyResult } from "#src/sim/space/sim-replies.ts";
import type { LiveMeetup, MeetupAccess, SimResult, SimState } from "#src/sim/space/sim-types.ts";

export type MeetupState = Pick<
  SimState,
  "activeMeetups" | "meetupAccess" | "avatars" | "dirtyPresence" | "occupants"
>;

export function meetupGuestOf(
  state: Pick<SimState, "meetupAccess">,
  zoneId: string,
  userId: string,
): { invitedOnly: boolean; isGuest: boolean } {
  let invitedOnly = false;
  let isGuest = false;
  for (const access of state.meetupAccess.values()) {
    if (access.zoneId !== zoneId || !access.reservesZone) continue;
    if (access.invitedOnly) invitedOnly = true;
    if (access.guestIds.has(userId)) isGuest = true;
  }
  return { invitedOnly, isGuest };
}

export function hostsLiveMeetup(state: Pick<SimState, "activeMeetups">, zoneId: string): boolean {
  return state.activeMeetups.some((m) => m.zoneId === zoneId);
}

export function seedMeetups(
  state: Pick<SimState, "activeMeetups" | "meetupAccess">,
  live: readonly LiveMeetup[],
) {
  for (const m of live) {
    state.activeMeetups.push(m.meetup);
    state.meetupAccess.set(m.meetup.meetupId, toAccess(m));
  }
}

export function startMeetup(state: MeetupState, live: LiveMeetup, now: number): SimResult {
  const r = emptyResult();
  const id = live.meetup.meetupId;
  const known = state.meetupAccess.has(id);
  const previousZoneId = state.meetupAccess.get(id)?.zoneId ?? null;
  state.activeMeetups = [...state.activeMeetups.filter((m) => m.meetupId !== id), live.meetup];
  state.meetupAccess.set(id, toAccess(live));
  if (!known || previousZoneId !== live.meetup.zoneId) {
    r.out.push({ to: { kind: "space" }, message: { type: "meetup:started", meetup: live.meetup, t: now } });
  }
  if (previousZoneId !== null && previousZoneId !== live.meetup.zoneId)
    refreshActivity(state, previousZoneId);
  if (live.meetup.zoneId !== null) refreshActivity(state, live.meetup.zoneId);
  return r;
}

export function endMeetup(state: MeetupState, meetupId: string, now: number): SimResult {
  const r = emptyResult();
  const access = state.meetupAccess.get(meetupId);
  if (!access) return r;
  state.meetupAccess.delete(meetupId);
  state.activeMeetups = state.activeMeetups.filter((m) => m.meetupId !== meetupId);
  r.out.push({
    to: { kind: "space" },
    message: { type: "meetup:ended", meetupId, zoneId: access.zoneId, t: now },
  });
  if (access.zoneId !== null) refreshActivity(state, access.zoneId);
  return r;
}

export function syncMeetupActivity(
  state: Pick<SimState, "activeMeetups" | "avatars" | "dirtyPresence">,
  userId: string,
  zoneId: string | null,
): void {
  const av = state.avatars.get(userId);
  if (!av) return;
  const inMeetup = zoneId !== null && hostsLiveMeetup(state, zoneId);
  if (inMeetup && av.presence.activity === null) setActivity(state, userId, "in_meetup");
  if (!inMeetup && av.presence.activity === "in_meetup") setActivity(state, userId, null);
}

function refreshActivity(state: MeetupState, zoneId: string): void {
  for (const userId of state.occupants.get(zoneId) ?? []) syncMeetupActivity(state, userId, zoneId);
}

function toAccess(live: LiveMeetup): MeetupAccess {
  return {
    zoneId: live.meetup.zoneId,
    reservesZone: live.reservesZone,
    invitedOnly: live.invitedOnly,
    guestIds: new Set(live.guestIds),
  };
}
