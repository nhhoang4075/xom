import { type RhythmPhase, rhythmPhaseAt, zoneRhythmShouldStop } from "#src/rules/focus.ts";
import { can } from "#src/rules/permissions.ts";
import { syncFocusZoneRhythm } from "#src/sim/focus/sim-focus.ts";
import { ack, emptyResult, reject } from "#src/sim/space/sim-replies.ts";
import type { Msg, SimResult, SimState } from "#src/sim/space/sim-types.ts";
import { occupantsOf } from "./zone-occupants.ts";

export type ZoneRhythmKind = "25_5" | "50_10";

export interface ZoneRhythmRuntime {
  zoneId: string;
  rhythm: ZoneRhythmKind;
  startedAt: number;
  startedBy: string;
  phase: RhythmPhase;
  phaseEndsAt: number;
  participants: Set<string>;
  emptySince: number | null;
}

export const ZONE_RHYTHM_EMPTY_TTL_MS = 10 * 60_000;

export type ZoneRhythmState = Pick<
  SimState,
  "avatars" | "zones" | "occupants" | "zoneRhythms" | "focusTrackers" | "dirtyPresence" | "newId"
>;

export function zoneRhythmDto(
  state: Pick<SimState, "zoneRhythms">,
  zoneId: string,
): Msg<"rhythm:state">["zoneRhythm"] {
  const zr = state.zoneRhythms.get(zoneId);
  if (!zr) return null;
  return {
    zoneId: zr.zoneId,
    rhythm: zr.rhythm,
    startedAt: zr.startedAt,
    startedBy: zr.startedBy,
    phase: zr.phase,
    phaseEndsAt: zr.phaseEndsAt,
    participantIds: [...zr.participants],
  };
}

function broadcastRhythm(
  state: Pick<SimState, "occupants" | "zoneRhythms">,
  zoneId: string,
  now: number,
  r: SimResult,
): void {
  const userIds = occupantsOf(state, zoneId);
  r.out.push({
    to: { kind: "users", userIds },
    message: { type: "rhythm:state", zoneId, zoneRhythm: zoneRhythmDto(state, zoneId), t: now },
  });
}

export function startZoneRhythm(
  state: ZoneRhythmState,
  userId: string,
  m: { clientMsgId: string; rhythm: ZoneRhythmKind },
  now: number,
): SimResult {
  const r = emptyResult();
  const av = state.avatars.get(userId);
  if (!av) return reject(r, userId, "rhythm:start", { code: "not_joined" }, m.clientMsgId);
  const zoneId = av.zoneId;
  if (!zoneId) return reject(r, userId, "rhythm:start", { code: "not_in_zone" }, m.clientMsgId);
  if (!can(av.role, "zone.rhythm_start", { inZone: true, isVisitor: av.isVisitor }))
    return reject(r, userId, "rhythm:start", { code: "forbidden" }, m.clientMsgId);
  if (state.zoneRhythms.has(zoneId))
    return reject(r, userId, "rhythm:start", { code: "rhythm_active" }, m.clientMsgId);

  const info = rhythmPhaseAt(m.rhythm, now, now);
  state.zoneRhythms.set(zoneId, {
    zoneId,
    rhythm: m.rhythm,
    startedAt: now,
    startedBy: userId,
    phase: info.phase,
    phaseEndsAt: info.phaseEndsAt,
    participants: new Set([userId]),
    emptySince: null,
  });
  syncFocusZoneRhythm(state, userId, now, r);
  broadcastRhythm(state, zoneId, now, r);
  return ack(r, userId, m.clientMsgId, now, zoneId);
}

export function stopZoneRhythm(
  state: ZoneRhythmState,
  userId: string,
  clientMsgId: string,
  now: number,
): SimResult {
  const r = emptyResult();
  const av = state.avatars.get(userId);
  if (!av) return reject(r, userId, "rhythm:stop", { code: "not_joined" }, clientMsgId);
  const zoneId = av.zoneId;
  if (!zoneId) return reject(r, userId, "rhythm:stop", { code: "not_in_zone" }, clientMsgId);
  const zr = state.zoneRhythms.get(zoneId);
  if (!zr) return reject(r, userId, "rhythm:stop", { code: "rhythm_not_active" }, clientMsgId);
  const starterInZone = state.occupants.get(zoneId)?.has(zr.startedBy) ?? false;
  if (
    !can(av.role, "zone.rhythm_stop", {
      inZone: true,
      isVisitor: av.isVisitor,
      isRhythmStarter: zr.startedBy === userId,
      rhythmStarterInZone: starterInZone,
    })
  ) {
    return reject(r, userId, "rhythm:stop", { code: "forbidden" }, clientMsgId);
  }
  const former = [...zr.participants];
  state.zoneRhythms.delete(zoneId);
  for (const uid of former) syncFocusZoneRhythm(state, uid, now, r);
  broadcastRhythm(state, zoneId, now, r);
  return ack(r, userId, clientMsgId, now, zoneId);
}

export function joinZoneRhythm(
  state: ZoneRhythmState,
  userId: string,
  clientMsgId: string,
  now: number,
): SimResult {
  const r = emptyResult();
  const av = state.avatars.get(userId);
  if (!av) return reject(r, userId, "rhythm:join", { code: "not_joined" }, clientMsgId);
  const zoneId = av.zoneId;
  if (!zoneId) return reject(r, userId, "rhythm:join", { code: "not_in_zone" }, clientMsgId);
  if (av.isVisitor) return reject(r, userId, "rhythm:join", { code: "forbidden" }, clientMsgId);
  const zr = state.zoneRhythms.get(zoneId);
  if (!zr) return reject(r, userId, "rhythm:join", { code: "rhythm_not_active" }, clientMsgId);

  if (!zr.participants.has(userId)) {
    zr.participants.add(userId);
    syncFocusZoneRhythm(state, userId, now, r);
    broadcastRhythm(state, zoneId, now, r);
  }
  return ack(r, userId, clientMsgId, now, zoneId);
}

export function leaveZoneRhythm(
  state: ZoneRhythmState,
  userId: string,
  clientMsgId: string,
  now: number,
): SimResult {
  const r = emptyResult();
  const av = state.avatars.get(userId);
  if (!av) return reject(r, userId, "rhythm:leave", { code: "not_joined" }, clientMsgId);
  const zoneId = av.zoneId;
  if (!zoneId) return reject(r, userId, "rhythm:leave", { code: "not_in_zone" }, clientMsgId);
  const zr = state.zoneRhythms.get(zoneId);
  if (!zr) return reject(r, userId, "rhythm:leave", { code: "rhythm_not_active" }, clientMsgId);

  if (zr.participants.delete(userId)) {
    syncFocusZoneRhythm(state, userId, now, r);
    if (zoneRhythmShouldStop({ startedAt: zr.startedAt, now, participantsInZone: zr.participants.size })) {
      state.zoneRhythms.delete(zoneId);
    }
    broadcastRhythm(state, zoneId, now, r);
  }
  return ack(r, userId, clientMsgId, now, zoneId);
}

export function onExitZoneRhythm(
  state: ZoneRhythmState,
  userId: string,
  zoneId: string,
  now: number,
  r: SimResult,
): void {
  const zr = state.zoneRhythms.get(zoneId);
  if (!zr) return;
  const removed = zr.participants.delete(userId);
  if (removed) syncFocusZoneRhythm(state, userId, now, r);
  const emptyZone = (state.occupants.get(zoneId)?.size ?? 0) === 0;
  if (
    zoneRhythmShouldStop({ startedAt: zr.startedAt, now, participantsInZone: 1 }) ||
    (!emptyZone && zr.participants.size === 0)
  ) {
    const former = [...zr.participants];
    state.zoneRhythms.delete(zoneId);
    for (const uid of former) syncFocusZoneRhythm(state, uid, now, r);
    broadcastRhythm(state, zoneId, now, r);
    return;
  }
  if (emptyZone) zr.emptySince ??= now;
  if (removed) broadcastRhythm(state, zoneId, now, r);
  else if (emptyZone) broadcastRhythm(state, zoneId, now, r);
}

export function onEnterZoneRhythm(state: ZoneRhythmState, zoneId: string, now: number, r: SimResult): void {
  const zr = state.zoneRhythms.get(zoneId);
  if (!zr || zr.emptySince === null) return;
  zr.emptySince = null;
  broadcastRhythm(state, zoneId, now, r);
}

export function restoreZoneRhythm(
  state: ZoneRhythmState,
  value: {
    zoneId: string;
    rhythm: ZoneRhythmKind;
    startedAt: number;
    startedBy: string;
    ttlMs: number | null;
  },
  now: number,
): void {
  const phase = rhythmPhaseAt(value.rhythm, value.startedAt, now);
  state.zoneRhythms.set(value.zoneId, {
    zoneId: value.zoneId,
    rhythm: value.rhythm,
    startedAt: value.startedAt,
    startedBy: value.startedBy,
    phase: phase.phase,
    phaseEndsAt: phase.phaseEndsAt,
    participants: new Set(),
    emptySince: value.ttlMs === null ? now : now - (ZONE_RHYTHM_EMPTY_TTL_MS - value.ttlMs),
  });
}

export function advanceZoneRhythms(state: ZoneRhythmState, now: number, r: SimResult): void {
  for (const [zoneId, zr] of [...state.zoneRhythms]) {
    const emptyExpired = zr.emptySince !== null && now - zr.emptySince >= ZONE_RHYTHM_EMPTY_TTL_MS;
    const maxElapsed = zoneRhythmShouldStop({ startedAt: zr.startedAt, now, participantsInZone: 1 });
    if (emptyExpired || maxElapsed) {
      const former = [...zr.participants];
      state.zoneRhythms.delete(zoneId);
      for (const uid of former) syncFocusZoneRhythm(state, uid, now, r);
      broadcastRhythm(state, zoneId, now, r);
      continue;
    }
    const info = rhythmPhaseAt(zr.rhythm, zr.startedAt, now);
    if (info.phase !== zr.phase || info.phaseEndsAt !== zr.phaseEndsAt) {
      zr.phase = info.phase;
      zr.phaseEndsAt = info.phaseEndsAt;
      broadcastRhythm(state, zoneId, now, r);
    }
  }
}
