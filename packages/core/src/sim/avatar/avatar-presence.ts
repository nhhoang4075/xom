import { emptyResult } from "#src/sim/space/sim-replies.ts";
import type { Activity, Avatar, PresenceStateValue, SimResult, SimState } from "#src/sim/space/sim-types.ts";

export type PresenceStore = Pick<SimState, "avatars" | "dirtyPresence">;

export function setPresence(
  state: PresenceStore,
  userId: string,
  presenceState: Exclude<PresenceStateValue, "offline">,
): SimResult {
  const av = state.avatars.get(userId);
  if (av && av.graceUntil === null) setPresenceState(state, av, presenceState);
  return emptyResult();
}

export function setActivity(state: PresenceStore, userId: string, activity: Activity): SimResult {
  const av = state.avatars.get(userId);
  if (av && av.presence.activity !== activity) {
    av.presence = { ...av.presence, activity };
    state.dirtyPresence.add(userId);
  }
  return emptyResult();
}

export function setPublishing(
  state: Pick<SimState, "avatars">,
  userId: string,
  publishing: boolean,
  now: number,
): SimResult {
  const r = emptyResult();
  const av = state.avatars.get(userId);
  if (!av || av.publishing === publishing) return r;
  if (publishing && av.graceUntil !== null) return r;
  av.publishing = publishing;
  r.out.push({
    to: { kind: "space" },
    message: { type: "media:publishing_changed", userId, publishing, t: now },
  });
  return r;
}

export function setPresenceState(
  state: Pick<SimState, "dirtyPresence">,
  av: Avatar,
  presenceState: PresenceStateValue,
): void {
  if (av.presence.state === presenceState) return;
  av.presence = { ...av.presence, state: presenceState };
  state.dirtyPresence.add(av.userId);
}
