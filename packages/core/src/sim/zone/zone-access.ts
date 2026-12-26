import type { Role } from "#src/rules/zone.ts";
import { emptyResult, toUser } from "#src/sim/space/sim-replies.ts";
import type { SimResult, SimState } from "#src/sim/space/sim-types.ts";
import { meetupSeenBy, sameMeetup } from "./zone-meetup.ts";

export type AccessState = Pick<SimState, "avatars" | "activeMeetups">;

export function setZoneAccess(
  state: AccessState,
  userId: string,
  zoneIds: readonly string[],
  now: number,
): SimResult {
  const r = emptyResult();
  const av = state.avatars.get(userId);
  if (!av) return r;
  const next = new Set(zoneIds);
  const changed = next.size !== av.zoneAccess.size || [...next].some((id) => !av.zoneAccess.has(id));
  av.zoneAccess = next;
  if (changed)
    r.out.push({
      to: toUser(userId),
      message: { type: "zone:access_changed", zoneIds: [...next], t: now },
    });
  return r;
}

export function setRole(state: AccessState, userId: string, role: Role, now: number): SimResult {
  const r = emptyResult();
  const av = state.avatars.get(userId);
  if (!av) return r;
  const before = state.activeMeetups.map((m) => meetupSeenBy(m, av));
  av.role = role;
  state.activeMeetups.forEach((m, i) => {
    const meetup = meetupSeenBy(m, av);
    if (!sameMeetup(before[i], meetup))
      r.out.push({ to: toUser(userId), message: { type: "meetup:started", meetup, t: now } });
  });
  return r;
}
