import { RECORDING_CONSENT_MS, type RecorderState } from "@xom/protocol/realtime";
import type { SimState } from "#src/sim/space/sim-types.ts";

export type RecordingPhase = "pending" | "starting" | "recording" | "stopping";

export type RecordingCancelReason = "declined" | "expired" | "emptied";

export type RecordingStopReason = "stopped" | "emptied" | "time_limit";

export interface RecordingRuntime {
  recordingId: string;
  zoneId: string;
  spaceItemId: string;
  byUserId: string;
  objectKey: string;
  phase: RecordingPhase;
  requestedAt: number;
  startedAt: number | null;
  egressId: string | null;
  answers: Map<string, boolean>;
  offers: Map<string, number>;
}

interface RecordingFactBase {
  recordingId: string;
  zoneId: string;
  spaceItemId: string;
  t: number;
}

export type RecordingFact =
  | (RecordingFactBase & { kind: "recording_requested"; byUserId: string; objectKey: string })
  | (RecordingFactBase & { kind: "recording_cancelled"; reason: RecordingCancelReason })
  | (RecordingFactBase & { kind: "recording_start_requested"; byUserId: string; objectKey: string })
  | (RecordingFactBase & {
      kind: "recording_stop_requested";
      egressId: string;
      reason: RecordingStopReason;
      byUserId: string | null;
    });

export function isRecordingFact(fact: { kind: string }): fact is RecordingFact {
  return fact.kind.startsWith("recording_");
}

export type RecorderRunState = Pick<SimState, "avatars" | "occupants" | "zones" | "recordings">;

export function consentExpiresAt(rec: Pick<RecordingRuntime, "requestedAt">): number {
  return rec.requestedAt + RECORDING_CONSENT_MS;
}

export function recorderStateOf(rec: RecordingRuntime): RecorderState {
  const live = rec.phase === "recording" || rec.phase === "stopping";
  return {
    zoneId: rec.zoneId,
    spaceItemId: rec.spaceItemId,
    recording: {
      recordingId: rec.recordingId,
      status: live ? "recording" : "pending",
      byUserId: rec.byUserId,
      startedAt: rec.startedAt,
    },
  };
}

export function recorderStates(state: Pick<SimState, "recordings">): RecorderState[] {
  return [...state.recordings.values()].map(recorderStateOf);
}

export function recordingById(
  state: Pick<SimState, "recordings">,
  recordingId: string,
): RecordingRuntime | undefined {
  for (const rec of state.recordings.values()) if (rec.recordingId === recordingId) return rec;
  return undefined;
}

export function gatingRecording(
  state: Pick<SimState, "recordings">,
  zoneId: string,
): RecordingRuntime | undefined {
  for (const rec of state.recordings.values())
    if (rec.zoneId === zoneId && rec.phase !== "pending") return rec;
  return undefined;
}
