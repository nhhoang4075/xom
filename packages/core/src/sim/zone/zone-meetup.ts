import type { ActiveMeetup } from "@xom/protocol/realtime";
import { can } from "#src/rules/permissions.ts";
import { emptyResult } from "#src/sim/space/sim-replies.ts";
import type { Avatar, SimResult, SimState, ZoneReservation } from "#src/sim/space/sim-types.ts";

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

export function meetupSeenBy(
  { meetup, inviteOnly, allowedUserIds }: ZoneReservation,
  av: Pick<Avatar, "userId" | "role" | "isVisitor">,
): ActiveMeetup {
  const visible = can(av.role, "meetup.view", {
    isVisitor: av.isVisitor,
    isAuthor: meetup.hostId === av.userId,
    isLiveMeetupInvitee: allowedUserIds.has(av.userId),
    zonePrivacy: inviteOnly ? "private" : "open",
  });
  return visible ? meetup : { ...meetup, title: null, hostId: null };
}

export const sameMeetup = (a: ActiveMeetup | undefined, b: ActiveMeetup) =>
  a !== undefined &&
  a.zoneId === b.zoneId &&
  a.title === b.title &&
  a.hostId === b.hostId &&
  a.startsAt === b.startsAt &&
  a.endsAt === b.endsAt;

function announceMeetup(
  state: MeetupState,
  old: ZoneReservation | undefined,
  next: ZoneReservation,
  now: number,
  r: SimResult,
): void {
  if (old === next) return;
  const groups = new Map<boolean, { meetup: ActiveMeetup; userIds: string[] }>();
  for (const av of state.avatars.values()) {
    const meetup = meetupSeenBy(next, av);
    if (old && sameMeetup(meetupSeenBy(old, av), meetup)) continue;
    const visible = meetup.title !== null;
    const group = groups.get(visible);
    if (group) group.userIds.push(av.userId);
    else groups.set(visible, { meetup, userIds: [av.userId] });
  }
  for (const { meetup, userIds } of groups.values())
    r.out.push({ to: { kind: "users", userIds }, message: { type: "meetup:started", meetup, t: now } });
}

export function advanceMeetups(state: MeetupState, now: number, r: SimResult = emptyResult()): SimResult {
  const live = state.reservations.filter((x) => x.meetup.startsAt <= now && now < x.meetup.endsAt);
  const before = state.activeMeetups;

  for (const { meetup: old } of before) {
    const next = live.find((m) => m.meetup.meetupId === old.meetupId);
    if (!next || next.meetup.zoneId !== old.zoneId)
      r.out.push({
        to: { kind: "space" },
        message: { type: "meetup:ended", meetupId: old.meetupId, zoneId: old.zoneId, t: now },
      });
  }
  for (const next of live)
    announceMeetup(
      state,
      before.find((m) => m.meetup.meetupId === next.meetup.meetupId),
      next,
      now,
      r,
    );
  before.splice(0, before.length, ...live);

  for (const av of state.avatars.values()) {
    if (av.npc) continue;
    const inMeetup = av.zoneId !== null && live.some((m) => m.meetup.zoneId === av.zoneId);
    const { activity } = av.presence;
    const next = activity === null && inMeetup ? "in_meetup" : activity;
    const settled = next === "in_meetup" && !inMeetup ? null : next;
    if (settled === activity) continue;
    av.presence = { ...av.presence, activity: settled };
    state.dirtyPresence.add(av.userId);
  }
  return r;
}
