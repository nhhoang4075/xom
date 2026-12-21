import { recordingConsent } from "#src/rules/recorder.ts";
import type { Msg, SimResult } from "#src/sim/space/sim-types.ts";
import { occupantsOf } from "#src/sim/zone/zone-occupants.ts";
import {
  type RecorderRunState,
  type RecordingCancelReason,
  type RecordingRuntime,
  type RecordingStopReason,
  recorderStateOf,
} from "./recorder-types.ts";

export function pushRecorderState(
  rec: Pick<RecordingRuntime, "zoneId" | "spaceItemId">,
  recording: RecordingRuntime | null,
  reason: Msg<"recorder:state">["reason"],
  now: number,
  r: SimResult,
): void {
  r.out.push({
    to: { kind: "space" },
    message: {
      type: "recorder:state",
      zoneId: rec.zoneId,
      spaceItemId: rec.spaceItemId,
      recording: recording ? recorderStateOf(recording).recording : null,
      reason,
      t: now,
    },
  });
}

export function cancelPending(
  state: Pick<RecorderRunState, "recordings">,
  rec: RecordingRuntime,
  reason: RecordingCancelReason,
  now: number,
  r: SimResult,
): void {
  state.recordings.delete(rec.spaceItemId);
  r.facts.push({
    kind: "recording_cancelled",
    recordingId: rec.recordingId,
    zoneId: rec.zoneId,
    spaceItemId: rec.spaceItemId,
    reason,
    t: now,
  });
  pushRecorderState(rec, null, reason, now, r);
}

export function beginStarting(rec: RecordingRuntime, now: number, r: SimResult): void {
  rec.phase = "starting";
  r.facts.push({
    kind: "recording_start_requested",
    recordingId: rec.recordingId,
    zoneId: rec.zoneId,
    spaceItemId: rec.spaceItemId,
    byUserId: rec.byUserId,
    objectKey: rec.objectKey,
    t: now,
  });
}

export function beginStop(
  rec: RecordingRuntime,
  egressId: string,
  reason: RecordingStopReason,
  byUserId: string | null,
  now: number,
  r: SimResult,
): void {
  rec.phase = "stopping";
  r.facts.push({
    kind: "recording_stop_requested",
    recordingId: rec.recordingId,
    zoneId: rec.zoneId,
    spaceItemId: rec.spaceItemId,
    egressId,
    reason,
    byUserId,
    t: now,
  });
}

export function noteRecordingZoneExit(
  state: Pick<RecorderRunState, "recordings" | "occupants">,
  zoneId: string,
  userId: string,
): void {
  const occupants = state.occupants.get(zoneId);
  for (const rec of state.recordings.values()) {
    if (rec.zoneId !== zoneId || rec.phase !== "starting" || rec.startCancellation) continue;
    if (!occupants?.size) rec.startCancellation = "emptied";
    else if (rec.byUserId === userId) rec.startCancellation = "requester_left";
  }
}

export function evaluateConsent(
  state: RecorderRunState,
  rec: RecordingRuntime,
  now: number,
  r: SimResult,
): void {
  if (rec.phase !== "pending") return;
  const verdict = recordingConsent(rec, new Set(occupantsOf(state, rec.zoneId)), now);
  if (verdict === "start") beginStarting(rec, now, r);
  else if (verdict !== "pending") cancelPending(state, rec, verdict, now, r);
}
