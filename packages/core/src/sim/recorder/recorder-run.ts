import { canStopRecording } from "#src/rules/permissions.ts";
import { recordingAutoStop } from "#src/rules/recorder.ts";
import { ack, emptyResult, reject } from "#src/sim/space/sim-replies.ts";
import type { Msg, SimResult } from "#src/sim/space/sim-types.ts";
import { occupantsOf } from "#src/sim/zone/zone-occupants.ts";
import { beginStop, evaluateConsent, pushRecorderState } from "./recorder-flow.ts";
import { type RecorderRunState, recordingById } from "./recorder-types.ts";

export function stopRecording(
  state: RecorderRunState,
  userId: string,
  m: { clientMsgId: string; spaceItemId: string },
  now: number,
): SimResult {
  const r = emptyResult();
  const ref = "recorder:stop";
  const av = state.avatars.get(userId);
  if (!av) return reject(r, userId, ref, { code: "not_joined" }, m.clientMsgId);
  const rec = state.recordings.get(m.spaceItemId);
  if (!rec) return reject(r, userId, ref, { code: "not_found" }, m.clientMsgId);
  if (av.isVisitor || !canStopRecording(av.role, userId, rec.byUserId))
    return reject(r, userId, ref, { code: "forbidden" }, m.clientMsgId);
  if (rec.phase !== "recording" || rec.egressId === null)
    return reject(
      r,
      userId,
      ref,
      { code: "conflict", detail: rec.phase === "stopping" ? "stopping" : "not_started" },
      m.clientMsgId,
    );
  beginStop(rec, rec.egressId, "stopped", userId, now, r);
  return ack(r, userId, m.clientMsgId, now);
}

export function advanceRecordings(state: RecorderRunState, now: number, r: SimResult): void {
  for (const rec of [...state.recordings.values()]) {
    if (rec.phase === "pending") {
      evaluateConsent(state, rec, now, r);
    } else if (rec.phase === "recording" && rec.startedAt !== null && rec.egressId !== null) {
      const stop = recordingAutoStop(rec.startedAt, new Set(occupantsOf(state, rec.zoneId)), now);
      if (stop) beginStop(rec, rec.egressId, stop, null, now, r);
    }
  }
}

export function recordingStarted(
  state: Pick<RecorderRunState, "recordings">,
  recordingId: string,
  started: { egressId: string; startedAt: number },
  now: number,
): SimResult {
  const r = emptyResult();
  const rec = recordingById(state, recordingId);
  if (rec?.phase !== "starting" || rec.startCancellation) return r;
  rec.phase = "recording";
  rec.egressId = started.egressId;
  rec.startedAt = started.startedAt;
  pushRecorderState(rec, rec, null, now, r);
  return r;
}

export function finishRecording(
  state: Pick<RecorderRunState, "recordings">,
  recordingId: string,
  reason: NonNullable<Msg<"recorder:state">["reason"]>,
  now: number,
): SimResult {
  const r = emptyResult();
  const rec = recordingById(state, recordingId);
  if (!rec) return r;
  state.recordings.delete(rec.spaceItemId);
  pushRecorderState(rec, null, reason, now, r);
  return r;
}
