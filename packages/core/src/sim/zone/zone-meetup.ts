import { emptyResult } from "#src/sim/space/sim-replies.ts";
import type { Msg, SimResult, SimState, ZoneReservation } from "#src/sim/space/sim-types.ts";

export type MeetupState = Pick<SimState, "reservations" | "activeMeetups" | "avatars" | "dirtyPresence">;

export function liveReservation(
  state: Pick<SimState, "reservations">,
  zoneId: string,
  now: number,
): ZoneReservation | undefined {
  return state.reservations.find(
    (r) => r.meetup.zoneId === zoneId && r.meetup.startsAt <= now && now < r.meetup.endsAt,
  );
}

const sameBrief = (a: Msg<"space:snapshot">["activeMeetups"][number], b: typeof a) =>
  a.zoneId === b.zoneId &&
  a.title === b.title &&
  a.hostId === b.hostId &&
  a.startsAt === b.startsAt &&
  a.endsAt === b.endsAt;

export function advanceMeetups(state: MeetupState, now: number, r: SimResult = emptyResult()): SimResult {
  const live = state.reservations
    .filter((x) => x.meetup.startsAt <= now && now < x.meetup.endsAt)
    .map((x) => x.meetup);
  const before = state.activeMeetups;

  for (const old of before) {
    const next = live.find((m) => m.meetupId === old.meetupId);
    if (!next || next.zoneId !== old.zoneId)
      r.out.push({
        to: { kind: "space" },
        message: { type: "meetup:ended", meetupId: old.meetupId, zoneId: old.zoneId, t: now },
      });
  }
  for (const meetup of live) {
    const old = before.find((m) => m.meetupId === meetup.meetupId);
    if (!old || !sameBrief(old, meetup))
      r.out.push({ to: { kind: "space" }, message: { type: "meetup:started", meetup, t: now } });
  }
  before.splice(0, before.length, ...live);

  for (const av of state.avatars.values()) {
    if (av.npc) continue;
    const inMeetup = av.zoneId !== null && live.some((m) => m.zoneId === av.zoneId);
    const { activity } = av.presence;
    const next = activity === null && inMeetup ? "in_meetup" : activity;
    const settled = next === "in_meetup" && !inMeetup ? null : next;
    if (settled === activity) continue;
    av.presence = { ...av.presence, activity: settled };
    state.dirtyPresence.add(av.userId);
  }
  return r;
}
