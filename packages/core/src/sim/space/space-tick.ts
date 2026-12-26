import { DIRS } from "@xom/protocol/enums";
import { applyBufferedInput } from "#src/sim/avatar/avatar-inputs.ts";
import { type LifecycleState, removeAvatar } from "#src/sim/avatar/avatar-lifecycle.ts";
import { type StepState, stepAvatar } from "#src/sim/avatar/avatar-step.ts";
import { syncDoors } from "#src/sim/door/door-sync.ts";
import { advanceFocus } from "#src/sim/focus/sim-focus.ts";
import { advanceRecordings } from "#src/sim/recorder/recorder-run.ts";
import type { RecorderRunState } from "#src/sim/recorder/recorder-types.ts";
import { cancelFarKnocks, expireKnocks } from "#src/sim/zone/zone-knock.ts";
import { advanceMeetups } from "#src/sim/zone/zone-meetup.ts";
import { syncZone, unlockZonesWithoutUnlockers } from "#src/sim/zone/zone-occupancy.ts";
import { advanceZoneRhythms } from "#src/sim/zone/zone-rhythm.ts";
import { emptyResult } from "./sim-replies.ts";
import type { Dir, Msg, SimResult, SimState } from "./sim-types.ts";

export type TickState = LifecycleState &
  StepState &
  RecorderRunState &
  Pick<SimState, "lastTickAt" | "doorGates" | "doorHooks" | "reservations" | "activeMeetups">;

const dirIndex = (d: Dir) => DIRS.indexOf(d);

export function runTick(state: TickState, now: number): SimResult {
  const r = emptyResult();
  state.tickNo++;
  state.lastTickAt = now;

  for (const av of [...state.avatars.values()])
    if (av.graceUntil !== null && now >= av.graceUntil) removeAvatar(state, av, now, r);

  expireKnocks(state, now, r);

  updateDoors(state, now);
  for (const av of state.avatars.values()) {
    applyBufferedInput(state, av);
    stepAvatar(state, av, now, r);
  }
  for (const av of state.avatars.values()) syncZone(state, av, now, r);
  unlockZonesWithoutUnlockers(state, now, r);
  cancelFarKnocks(state, now, r);
  advanceFocus(state, now, r);
  advanceZoneRhythms(state, now, r);
  advanceMeetups(state, now, r);
  advanceRecordings(state, now, r);

  for (const userId of state.dirtyPresence) {
    const av = state.avatars.get(userId);
    if (av)
      r.out.push({
        to: { kind: "space" },
        message: { type: "presence:changed", userId, presence: { ...av.presence }, t: now },
      });
  }
  state.dirtyPresence.clear();

  const delta: Msg<"avatars:delta">["avatars"] = [];
  for (const av of state.avatars.values()) {
    const flags = dirIndex(av.dir) | (av.moving ? 4 : 0);
    const x = Math.max(0, Math.round(av.x));
    const y = Math.max(0, Math.round(av.y));
    const s = av.sent;
    if (x !== s.x || y !== s.y || av.elevation !== s.elevation || flags !== s.state) {
      delta.push([av.shortId, x, y, av.elevation, flags]);
      av.sent = { x, y, elevation: av.elevation, state: flags };
    }
  }
  if (delta.length)
    r.out.push({
      to: { kind: "space" },
      message: { type: "avatars:delta", tick: state.tickNo, t: now, avatars: delta },
    });
  return r;
}

function updateDoors(
  state: Pick<SimState, "map" | "avatars" | "doorGates" | "doorHooks">,
  now: number,
): void {
  syncDoors(state.map, state.avatars.values(), { gates: state.doorGates, hooks: state.doorHooks, now });
}
