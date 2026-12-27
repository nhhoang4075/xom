import {
  FOCUS_CHECK_INTERVAL_MS,
  FOCUS_CHECK_TIMEOUT_MS,
  type FocusEndReason,
  type FocusRhythmSegment,
  type FocusState,
  focusAdvance,
  focusApply,
  focusCheckPending,
  focusNextDeadline,
  focusWorkSeconds,
  type Rhythm,
  startFocus,
} from "#src/rules/focus.ts";
import { setActivity } from "#src/sim/avatar/avatar-presence.ts";
import { ack, emptyResult, reject, toUser } from "#src/sim/space/sim-replies.ts";
import type { Msg, SimResult, SimState } from "#src/sim/space/sim-types.ts";

export interface FocusTracker {
  focusSessionId: string;
  userId: string;
  rhythm: Rhythm;
  rhythmAnchorAt: number;
  rhythmSegments: FocusRhythmSegment[];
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
  const focusedSeconds = focusWorkSeconds(tracker.rhythmSegments, ended.endedAt);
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

function requestCheck(tracker: FocusTracker, checkId: string, deadline: number, now: number, r: SimResult) {
  r.facts.push({
    kind: "focus_check_requested",
    focusSessionId: tracker.focusSessionId,
    userId: tracker.userId,
    checkId,
    deadline,
    at: now,
  });
}

function dispatchCheckIfNeeded(state: FocusSimState, tracker: FocusTracker, now: number, r: SimResult): void {
  if (tracker.state.status !== "checking") return;
  if (tracker.checkDispatchedAt === tracker.state.checkSentAt) return;
  const checkId = state.newId();
  tracker.pendingCheckId = checkId;
  tracker.checkDispatchedAt = tracker.state.checkSentAt;
  requestCheck(tracker, checkId, tracker.state.checkSentAt + FOCUS_CHECK_TIMEOUT_MS, now, r);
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

export function dispatchPendingCheck(
  state: FocusSimState,
  tracker: FocusTracker,
  now: number,
  r: SimResult,
): void {
  if (tracker.state.status !== "checking") return;
  if (!tracker.pendingCheckId) {
    tracker.pendingCheckId = state.newId();
    requestCheck(tracker, tracker.pendingCheckId, tracker.state.checkSentAt + FOCUS_CHECK_TIMEOUT_MS, now, r);
  }
  tracker.checkDispatchedAt = tracker.state.checkSentAt;
  r.out.push({
    to: toUser(tracker.userId),
    message: {
      type: "focus:check",
      focusSessionId: tracker.focusSessionId,
      checkId: tracker.pendingCheckId,
      deadline: tracker.state.checkSentAt + FOCUS_CHECK_TIMEOUT_MS,
      t: now,
    },
  });
}

function publishFocusStarted(state: FocusSimState, tracker: FocusTracker, now: number, r: SimResult): void {
  const av = state.avatars.get(tracker.userId);
  if (!av) return;
  av.focusSession = briefOf(state, tracker);
  if (av.showFocusing) setActivity(state, tracker.userId, "focusing");
  r.out.push({
    to: toUser(tracker.userId),
    message: { type: "focus:started", focusSession: av.focusSession, t: now },
  });
}

function beginFocusSession(
  state: FocusSimState,
  userId: string,
  rhythm: Rhythm,
  rhythmAnchorAt: number,
  now: number,
  r: SimResult,
): FocusTracker {
  const av = state.avatars.get(userId);
  const focusSessionId = state.newId();
  const tracker: FocusTracker = {
    focusSessionId,
    userId,
    rhythm,
    rhythmAnchorAt,
    rhythmSegments: [{ rhythm, anchorAt: rhythmAnchorAt, startedAt: now }],
    zoneId: av?.zoneId ?? null,
    state: startFocus(now),
    pendingCheckId: null,
    checkDispatchedAt: null,
  };
  state.focusTrackers.set(userId, tracker);
  publishFocusStarted(state, tracker, now, r);
  r.facts.push({
    kind: "focus_started",
    focusSessionId,
    userId,
    rhythm,
    rhythmAnchorAt,
    zoneId: tracker.zoneId,
    startedAt: now,
  });
  return tracker;
}

function changeFocusRhythm(
  tracker: FocusTracker,
  rhythm: Rhythm,
  anchorAt: number,
  zoneId: string | null,
  now: number,
): boolean {
  if (tracker.rhythm === rhythm && tracker.rhythmAnchorAt === anchorAt && tracker.zoneId === zoneId)
    return false;
  tracker.rhythm = rhythm;
  tracker.rhythmAnchorAt = anchorAt;
  tracker.zoneId = zoneId;
  tracker.rhythmSegments.push({ rhythm, anchorAt, startedAt: now });
  return true;
}

export function startFocusSession(
  state: FocusSimState,
  userId: string,
  m: { clientMsgId: string; rhythm: Rhythm; label?: string },
  now: number,
  sameConnection: boolean,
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
    } else if (sameConnection) {
      return reject(r, userId, "focus:start", { code: "focus_active" }, m.clientMsgId);
    } else {
      const replaced = focusApply(existing.state, { type: "replaced", t: now });
      if (replaced.status === "ended") finalizeFocus(state, existing, replaced, now, r);
    }
  }

  const tracker = beginFocusSession(state, userId, m.rhythm, now, now, r);
  return ack(r, userId, m.clientMsgId, now, tracker.focusSessionId);
}

export function stopFocusSession(
  state: FocusSimState,
  userId: string,
  clientMsgId: string,
  now: number,
): SimResult {
  const r = emptyResult();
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
  if (!focusCheckPending(tracker.state) || tracker.pendingCheckId !== m.checkId)
    return reject(r, userId, "focus:confirm", { code: "conflict" });

  const answered = focusApply(tracker.state, { type: "answer", t: now });
  if (focusCheckPending(answered)) return reject(r, userId, "focus:confirm", { code: "conflict" });
  tracker.state = answered;
  tracker.pendingCheckId = null;
  if (answered.status === "ended") {
    finalizeFocus(state, tracker, answered, now, r);
    return r;
  }
  publishFocusStarted(state, tracker, now, r);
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

export function transferFocusTracker(
  from: FocusSimState,
  to: FocusSimState,
  userId: string,
  now: number,
): { transferred: boolean; result: SimResult } {
  const result = emptyResult();
  const tracker = from.focusTrackers.get(userId);
  if (!tracker || to.focusTrackers.has(userId)) return { transferred: false, result };
  const advanced = focusAdvance(focusApply(tracker.state, { type: "reconnect", t: now }), now);
  if (advanced.status === "ended") {
    finalizeFocus(from, tracker, advanced, now, result);
    return { transferred: false, result };
  }
  from.focusTrackers.delete(userId);
  const previousAvatar = from.avatars.get(userId);
  if (previousAvatar) previousAvatar.focusSession = null;
  setActivity(from, userId, null);
  tracker.zoneId = null;
  to.focusTrackers.set(userId, tracker);
  reconnectFocus(to, userId, now, result);
  return { transferred: true, result };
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
  const next = focusAdvance(focusApply(tracker.state, { type: "reconnect", t: now }), now);
  tracker.state = next;
  if (next.status === "ended") {
    finalizeFocus(state, tracker, next, now, r);
    return;
  }
  av.focusSession = briefOf(state, tracker);
  setActivity(state, userId, av.showFocusing ? "focusing" : null);
  if (tracker.state.status === "checking") dispatchPendingCheck(state, tracker, now, r);
}

export function setShowFocusing(state: FocusSimState, userId: string, showFocusing: boolean): SimResult {
  const av = state.avatars.get(userId);
  if (!av) return emptyResult();
  av.showFocusing = showFocusing;
  if (!showFocusing && av.presence.activity === "focusing") return setActivity(state, userId, null);
  if (showFocusing && av.focusSession && av.presence.activity === null)
    return setActivity(state, userId, "focusing");
  return emptyResult();
}

export function syncFocusZoneRhythm(state: FocusSimState, userId: string, now: number, r: SimResult): void {
  const tracker = state.focusTrackers.get(userId);
  const av = state.avatars.get(userId);
  if (!av) return;
  const zr = av.zoneId ? state.zoneRhythms.get(av.zoneId) : undefined;
  const joined = zr?.participants.has(userId) ?? false;
  if (joined && zr) {
    if (!tracker) {
      beginFocusSession(state, userId, zr.rhythm, zr.startedAt, now, r);
      return;
    }
    if (changeFocusRhythm(tracker, zr.rhythm, zr.startedAt, av.zoneId, now)) {
      r.facts.push({
        kind: "focus_rhythm_changed",
        focusSessionId: tracker.focusSessionId,
        userId,
        rhythm: tracker.rhythm,
        rhythmSegments: [...tracker.rhythmSegments],
        zoneId: av.zoneId,
        at: now,
      });
      publishFocusStarted(state, tracker, now, r);
    }
  } else if (tracker && tracker.rhythm !== "free") {
    if (changeFocusRhythm(tracker, "free", now, av.zoneId, now)) {
      r.facts.push({
        kind: "focus_rhythm_changed",
        focusSessionId: tracker.focusSessionId,
        userId,
        rhythm: tracker.rhythm,
        rhythmSegments: [...tracker.rhythmSegments],
        zoneId: av.zoneId,
        at: now,
      });
      publishFocusStarted(state, tracker, now, r);
    }
  }
  const active = state.focusTrackers.get(userId);
  if (active) av.focusSession = briefOf(state, active);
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
