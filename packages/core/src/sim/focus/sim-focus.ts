import {
  FOCUS_CHECK_INTERVAL_MS,
  FOCUS_CHECK_TIMEOUT_MS,
  type FocusEndReason,
  type FocusState,
  focusAdvance,
  focusApply,
  focusNextDeadline,
  type Rhythm,
  startFocus,
  workMsBetween,
} from "#src/rules/focus.ts";
import { setActivity } from "#src/sim/avatar/avatar-presence.ts";
import { ack, emptyResult, reject, toUser } from "#src/sim/space/sim-replies.ts";
import type { Msg, SimResult, SimState } from "#src/sim/space/sim-types.ts";

export interface FocusTracker {
  focusSessionId: string;
  userId: string;
  rhythm: Rhythm;
  zoneId: string | null;
  state: FocusState;
  pendingCheckId: string | null;
  checkDispatchedAt: number | null;
}

export type FocusSimState = Pick<
  SimState,
  "avatars" | "focusTrackers" | "zoneRhythms" | "dirtyPresence" | "newId"
>;

function briefOf(state: FocusSimState, tracker: FocusTracker): Msg<"focus:started">["focusSession"] {
  const av = state.avatars.get(tracker.userId);
  const zr = av?.zoneId ? state.zoneRhythms.get(av.zoneId) : undefined;
  const zoneRhythmZoneId = zr?.participants.has(tracker.userId) ? zr.zoneId : null;
  const nextCheckAt = focusNextDeadline(tracker.state) ?? tracker.state.startedAt + FOCUS_CHECK_INTERVAL_MS;
  return {
    focusSessionId: tracker.focusSessionId,
    rhythm: tracker.rhythm,
    startedAt: tracker.state.startedAt,
    zoneRhythmZoneId,
    nextCheckAt,
  };
}

function finalizeFocus(
  state: FocusSimState,
  tracker: FocusTracker,
  ended: Extract<FocusState, { status: "ended" }>,
  now: number,
  r: SimResult,
): void {
  state.focusTrackers.delete(tracker.userId);
  const av = state.avatars.get(tracker.userId);
  if (av) {
    av.focusSession = null;
    if (av.presence.activity === "focusing") {
      av.presence.activity = null;
      state.dirtyPresence.add(av.userId);
    }
  }
  const workMs = workMsBetween(tracker.rhythm, ended.startedAt, ended.startedAt, ended.endedAt);
  const focusedSeconds = Math.max(0, Math.floor(workMs / 1000));
  const focusedMinutes = Math.floor(focusedSeconds / 60);
  r.out.push({
    to: toUser(tracker.userId),
    message: {
      type: "focus:ended",
      focusSessionId: tracker.focusSessionId,
      reason: ended.endReason,
      startedAt: ended.startedAt,
      endedAt: ended.endedAt,
      focusedMinutes,
      t: now,
    },
  });
  r.facts.push({
    kind: "focus_ended",
    focusSessionId: tracker.focusSessionId,
    userId: tracker.userId,
    rhythm: tracker.rhythm,
    startedAt: ended.startedAt,
    endedAt: ended.endedAt,
    focusedSeconds,
    focusedMinutes,
    reason: ended.endReason,
  });
}

function dispatchCheckIfNeeded(state: FocusSimState, tracker: FocusTracker, now: number, r: SimResult): void {
  if (tracker.state.status !== "checking") return;
  if (tracker.checkDispatchedAt === tracker.state.checkSentAt) return;
  const checkId = state.newId();
  tracker.pendingCheckId = checkId;
  tracker.checkDispatchedAt = tracker.state.checkSentAt;
  r.out.push({
    to: toUser(tracker.userId),
    message: {
      type: "focus:check",
      focusSessionId: tracker.focusSessionId,
      checkId,
      deadline: tracker.state.checkSentAt + FOCUS_CHECK_TIMEOUT_MS,
      t: now,
    },
  });
}

export function startFocusSession(
  state: FocusSimState,
  userId: string,
  m: { clientMsgId: string; rhythm: Rhythm; label?: string },
  now: number,
): SimResult {
  const r = emptyResult();
  const av = state.avatars.get(userId);
  if (!av) return reject(r, userId, "focus:start", { code: "not_joined" }, m.clientMsgId);
  if (av.isVisitor) return reject(r, userId, "focus:start", { code: "forbidden" }, m.clientMsgId);

  const existing = state.focusTrackers.get(userId);
  if (existing) {
    const advanced = focusAdvance(existing.state, now);
    if (advanced.status === "ended") {
      finalizeFocus(state, existing, advanced, now, r);
    } else {
      return reject(r, userId, "focus:start", { code: "focus_active" }, m.clientMsgId);
    }
  }

  const focusSessionId = state.newId();
  const tracker: FocusTracker = {
    focusSessionId,
    userId,
    rhythm: m.rhythm,
    zoneId: av.zoneId,
    state: startFocus(now),
    pendingCheckId: null,
    checkDispatchedAt: null,
  };
  state.focusTrackers.set(userId, tracker);
  av.focusSession = briefOf(state, tracker);
  setActivity(state, userId, "focusing");
  r.out.push({
    to: toUser(userId),
    message: { type: "focus:started", focusSession: av.focusSession, t: now },
  });
  r.facts.push({
    kind: "focus_started",
    focusSessionId,
    userId,
    rhythm: m.rhythm,
    zoneId: av.zoneId,
    startedAt: now,
  });
  return ack(r, userId, m.clientMsgId, now, focusSessionId);
}

export function stopFocusSession(
  state: FocusSimState,
  userId: string,
  clientMsgId: string,
  now: number,
): SimResult {
  const r = emptyResult();
  if (!state.avatars.has(userId)) return reject(r, userId, "focus:stop", { code: "not_joined" }, clientMsgId);
  const tracker = state.focusTrackers.get(userId);
  if (!tracker) return reject(r, userId, "focus:stop", { code: "focus_not_active" }, clientMsgId);
  const next = focusApply(tracker.state, { type: "stop", t: now });
  if (next.status !== "ended")
    return reject(r, userId, "focus:stop", { code: "focus_not_active" }, clientMsgId);
  finalizeFocus(state, tracker, next, now, r);
  return ack(r, userId, clientMsgId, now, tracker.focusSessionId);
}

export function confirmFocusCheck(
  state: FocusSimState,
  userId: string,
  m: { focusSessionId: string; checkId: string },
  now: number,
): SimResult {
  const r = emptyResult();
  const av = state.avatars.get(userId);
  if (!av) return reject(r, userId, "focus:confirm", { code: "not_joined" });
  const tracker = state.focusTrackers.get(userId);
  if (!tracker || tracker.focusSessionId !== m.focusSessionId)
    return reject(r, userId, "focus:confirm", { code: "focus_not_active" });

  const advanced = focusAdvance(tracker.state, now);
  tracker.state = advanced;
  if (advanced.status === "ended") {
    finalizeFocus(state, tracker, advanced, now, r);
    return reject(r, userId, "focus:confirm", { code: "focus_not_active" });
  }
  dispatchCheckIfNeeded(state, tracker, now, r);
  if (tracker.state.status !== "checking" || tracker.pendingCheckId !== m.checkId)
    return reject(r, userId, "focus:confirm", { code: "conflict" });

  const answered = focusApply(tracker.state, { type: "answer", t: now });
  tracker.state = answered;
  tracker.pendingCheckId = null;
  if (answered.status === "ended") {
    finalizeFocus(state, tracker, answered, now, r);
    return r;
  }
  av.focusSession = briefOf(state, tracker);
  r.facts.push({
    kind: "focus_confirmed",
    focusSessionId: tracker.focusSessionId,
    userId,
    lastConfirmedAt: now,
  });
  return r;
}

export function replaceFocusSession(state: FocusSimState, userId: string, now: number): SimResult {
  const r = emptyResult();
  const tracker = state.focusTrackers.get(userId);
  if (!tracker) return r;
  const next = focusApply(tracker.state, { type: "replaced", t: now });
  if (next.status === "ended") finalizeFocus(state, tracker, next, now, r);
  return r;
}

export function endFocusOnLeave(
  state: FocusSimState,
  userId: string,
  now: number,
  r: SimResult,
  reason: FocusEndReason = "disconnected",
): void {
  const tracker = state.focusTrackers.get(userId);
  if (!tracker) return;
  const advanced = focusAdvance(tracker.state, now);
  if (advanced.status === "ended") {
    finalizeFocus(state, tracker, advanced, now, r);
    return;
  }
  const endedAt =
    advanced.status === "disconnected"
      ? advanced.checkSentAt !== null
        ? Math.min(advanced.disconnectedAt, advanced.lastConfirmedAt)
        : advanced.disconnectedAt
      : advanced.status === "checking"
        ? advanced.lastConfirmedAt
        : now;
  finalizeFocus(
    state,
    tracker,
    { status: "ended", startedAt: advanced.startedAt, endedAt, endReason: reason },
    now,
    r,
  );
}

export function disconnectFocus(state: FocusSimState, userId: string, now: number, r: SimResult): void {
  const tracker = state.focusTrackers.get(userId);
  if (!tracker) return;
  const next = focusApply(tracker.state, { type: "disconnect", t: now });
  tracker.state = next;
  if (next.status === "ended") finalizeFocus(state, tracker, next, now, r);
}

export function reconnectFocus(state: FocusSimState, userId: string, now: number, r: SimResult): void {
  const tracker = state.focusTrackers.get(userId);
  const av = state.avatars.get(userId);
  if (!tracker || !av) return;
  const next = focusApply(tracker.state, { type: "reconnect", t: now });
  tracker.state = next;
  if (next.status === "ended") {
    finalizeFocus(state, tracker, next, now, r);
    return;
  }
  av.focusSession = briefOf(state, tracker);
  setActivity(state, userId, "focusing");
  dispatchCheckIfNeeded(state, tracker, now, r);
}

export function syncFocusZoneRhythm(state: FocusSimState, userId: string): void {
  const tracker = state.focusTrackers.get(userId);
  const av = state.avatars.get(userId);
  if (!tracker || !av) return;
  av.focusSession = briefOf(state, tracker);
}

export function advanceFocus(state: FocusSimState, now: number, r: SimResult): void {
  for (const tracker of [...state.focusTrackers.values()]) {
    const next = focusAdvance(tracker.state, now);
    tracker.state = next;
    if (next.status === "ended") {
      finalizeFocus(state, tracker, next, now, r);
      continue;
    }
    dispatchCheckIfNeeded(state, tracker, now, r);
    const av = state.avatars.get(tracker.userId);
    if (av) av.focusSession = briefOf(state, tracker);
  }
}
