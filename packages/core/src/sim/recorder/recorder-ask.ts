import { RECORDING_CONSENT_MS } from "@xom/protocol/realtime";
import { canRequestRecording } from "#src/rules/permissions.ts";
import { recordingObjectKey } from "#src/rules/recorder.ts";
import { type MoveOutState, moveOutOfZone } from "#src/sim/avatar/avatar-move-out.ts";
import { ack, emptyResult, reject, toUser } from "#src/sim/space/sim-replies.ts";
import type { Avatar, SimResult } from "#src/sim/space/sim-types.ts";
import { occupantsOf } from "#src/sim/zone/zone-occupants.ts";
import { evaluateConsent, pushRecorderState } from "./recorder-flow.ts";
import {
  consentExpiresAt,
  type RecorderRunState,
  type RecordingRuntime,
  recordingById,
} from "./recorder-types.ts";

export interface RecorderItem {
  zoneId: string | null;
  isLiveMeetupHost: boolean;
}

export function requestRecording(
  state: RecorderRunState & { spaceId: string; newId: () => string },
  userId: string,
  m: { clientMsgId: string; spaceItemId: string },
  item: RecorderItem | null,
  now: number,
): SimResult {
  const r = emptyResult();
  const ref = "recorder:request";
  const av = state.avatars.get(userId);
  if (!av) return reject(r, userId, ref, { code: "not_joined" }, m.clientMsgId);
  if (!item || item.zoneId === null || !state.zones.has(item.zoneId))
    return reject(r, userId, ref, { code: "not_found" }, m.clientMsgId);
  if (av.zoneId !== item.zoneId) return reject(r, userId, ref, { code: "not_in_zone" }, m.clientMsgId);
  if (av.isVisitor || !canRequestRecording(av.role, item.isLiveMeetupHost))
    return reject(r, userId, ref, { code: "forbidden" }, m.clientMsgId);
  if (state.recordings.has(m.spaceItemId))
    return reject(r, userId, ref, { code: "conflict", detail: "recording_active" }, m.clientMsgId);

  const recordingId = state.newId();
  const rec: RecordingRuntime = {
    recordingId,
    zoneId: item.zoneId,
    spaceItemId: m.spaceItemId,
    byUserId: userId,
    objectKey: recordingObjectKey(state.spaceId, recordingId),
    phase: "pending",
    requestedAt: now,
    startedAt: null,
    startCancellation: null,
    egressId: null,
    answers: new Map([[userId, true]]),
    offers: new Map(),
  };
  state.recordings.set(m.spaceItemId, rec);
  r.facts.push({
    kind: "recording_requested",
    recordingId,
    zoneId: rec.zoneId,
    spaceItemId: rec.spaceItemId,
    byUserId: userId,
    objectKey: rec.objectKey,
    t: now,
  });
  r.out.push({
    to: { kind: "users", userIds: occupantsOf(state, rec.zoneId) },
    message: consentRequested(rec, consentExpiresAt(rec), now),
  });
  pushRecorderState(rec, rec, null, now, r);
  ack(r, userId, m.clientMsgId, now, recordingId);
  evaluateConsent(state, rec, now, r);
  return r;
}

export function answerRecording(
  state: RecorderRunState & MoveOutState,
  userId: string,
  m: { clientMsgId: string; recordingId: string; accept: boolean },
  now: number,
): SimResult {
  const r = emptyResult();
  const ref = "recorder:consent";
  const av = state.avatars.get(userId);
  if (!av) return reject(r, userId, ref, { code: "not_joined" }, m.clientMsgId);
  const rec = recordingById(state, m.recordingId);
  if (!rec) return reject(r, userId, ref, { code: "not_found" }, m.clientMsgId);
  const inZone = av.zoneId === rec.zoneId;

  if (rec.phase === "pending" && inZone) {
    if (now >= consentExpiresAt(rec)) {
      evaluateConsent(state, rec, now, r);
      return reject(r, userId, ref, { code: "conflict", detail: "not_pending" }, m.clientMsgId);
    }
    rec.answers.set(userId, m.accept);
    ack(r, userId, m.clientMsgId, now);
    if (!m.accept) {
      moveOutOfZone(state, av, now, r);
      r.out.push({
        to: toUser(userId),
        message: { type: "zone:blocked", zoneId: rec.zoneId, reason: "recording", canKnock: false, t: now },
      });
    }
    evaluateConsent(state, rec, now, r);
    return r;
  }

  if (inZone) {
    if (m.accept && rec.answers.get(userId) === true) return ack(r, userId, m.clientMsgId, now);
    return reject(r, userId, ref, { code: "conflict", detail: "not_pending" }, m.clientMsgId);
  }
  const expiresAt = rec.offers.get(userId);
  if (expiresAt === undefined)
    return reject(
      r,
      userId,
      ref,
      { code: rec.phase === "pending" ? "not_in_zone" : "forbidden" },
      m.clientMsgId,
    );
  rec.offers.delete(userId);
  if (now >= expiresAt) return reject(r, userId, ref, { code: "conflict", detail: "expired" }, m.clientMsgId);
  rec.answers.set(userId, m.accept);
  return ack(r, userId, m.clientMsgId, now);
}

export function offerRecording(
  state: Pick<RecorderRunState, "recordings" | "avatars">,
  userId: string,
  zoneId: string,
  now: number,
  r: SimResult,
): void {
  if (state.avatars.get(userId)?.npc) return;
  for (const rec of state.recordings.values()) {
    if (rec.zoneId !== zoneId) continue;
    const pending = rec.phase === "pending";
    if (pending && rec.answers.get(userId) !== false) continue;
    const expiresAt = pending ? consentExpiresAt(rec) : now + RECORDING_CONSENT_MS;
    if (now >= expiresAt) continue;
    rec.offers.set(userId, expiresAt);
    r.out.push({ to: toUser(userId), message: consentRequested(rec, expiresAt, now) });
  }
}

export function onEnterZoneRecording(
  state: Pick<RecorderRunState, "recordings">,
  av: Pick<Avatar, "userId">,
  zoneId: string,
  now: number,
  r: SimResult,
): void {
  for (const rec of state.recordings.values()) {
    if (rec.zoneId !== zoneId || rec.phase !== "pending" || rec.answers.has(av.userId)) continue;
    r.out.push({ to: toUser(av.userId), message: consentRequested(rec, consentExpiresAt(rec), now) });
  }
}

export function onResumeRecording(
  state: Pick<RecorderRunState, "recordings">,
  av: Pick<Avatar, "userId" | "zoneId">,
  now: number,
  r: SimResult,
): void {
  for (const rec of state.recordings.values()) {
    if (rec.phase === "pending" && av.zoneId === rec.zoneId && !rec.answers.has(av.userId)) {
      const expiresAt = consentExpiresAt(rec);
      if (now < expiresAt)
        r.out.push({ to: toUser(av.userId), message: consentRequested(rec, expiresAt, now) });
      continue;
    }
    const expiresAt = rec.offers.get(av.userId);
    if (expiresAt !== undefined && now < expiresAt)
      r.out.push({ to: toUser(av.userId), message: consentRequested(rec, expiresAt, now) });
  }
}

function consentRequested(rec: RecordingRuntime, expiresAt: number, now: number) {
  return {
    type: "recorder:consent_requested" as const,
    recordingId: rec.recordingId,
    zoneId: rec.zoneId,
    spaceItemId: rec.spaceItemId,
    byUserId: rec.byUserId,
    expiresAt,
    t: now,
  };
}
