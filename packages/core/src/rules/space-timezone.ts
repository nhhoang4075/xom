import { dayIndex, dayStart } from "./time.ts";

export interface SpaceTimezoneState {
  timezone: string;
  timezoneChangedAt: number | null;
  pendingTimezone: string | null;
  timezoneEffectiveAt: number | null;
}

export type SpaceTimezoneRequest =
  | { outcome: "unchanged"; state: SpaceTimezoneState }
  | { outcome: "limited"; state: SpaceTimezoneState }
  | { outcome: "changed"; state: SpaceTimezoneState };

export function settleSpaceTimezone(state: SpaceTimezoneState, now: number): SpaceTimezoneState {
  if (state.pendingTimezone === null || state.timezoneEffectiveAt === null || now < state.timezoneEffectiveAt)
    return state;
  return { ...state, timezone: state.pendingTimezone, pendingTimezone: null, timezoneEffectiveAt: null };
}

export function requestSpaceTimezone(
  state: SpaceTimezoneState,
  requested: string,
  now: number,
): SpaceTimezoneRequest {
  const current = settleSpaceTimezone(state, now);
  if (requested === (current.pendingTimezone ?? current.timezone))
    return { outcome: "unchanged", state: current };
  if (
    current.timezoneChangedAt !== null &&
    dayIndex(current.timezoneChangedAt, current.timezone) === dayIndex(now, current.timezone)
  )
    return { outcome: "limited", state: current };
  if (requested === current.timezone)
    return {
      outcome: "changed",
      state: { ...current, timezoneChangedAt: now, pendingTimezone: null, timezoneEffectiveAt: null },
    };
  return {
    outcome: "changed",
    state: {
      timezone: current.timezone,
      timezoneChangedAt: now,
      pendingTimezone: requested,
      timezoneEffectiveAt: dayStart(dayIndex(now, current.timezone) + 1, current.timezone),
    },
  };
}
