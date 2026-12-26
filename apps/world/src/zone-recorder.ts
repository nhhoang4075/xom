import type { Recorder } from "@xom/core/ports/recorder";
import { fullJitterDelay } from "@xom/core/rules";
import type { RecordingFact } from "@xom/core/sim";
import type { Db } from "@xom/db";
import {
  cancelPendingRecording,
  cancelUnannouncedRecordingStart,
  failRecordingStart,
  insertPendingRecording,
  listLiveRecordings,
  markRecordingStarted,
  markRecordingStopped,
  markUnannouncedRecordingProcessing,
} from "@xom/services";
import type { BusRetryOptions } from "./bus-publish.ts";
import type { Logger } from "./logger.ts";
import type { MediaRemovals } from "./media-removals.ts";
import type { RecordingBusPublisher } from "./recording-bus.ts";
import { createSerialQueue } from "./serial-queue.ts";
import type { SpaceRuntime, SpaceRuntimes } from "./space-registry.ts";

const STOP_ATTEMPTS = 3;
const STOP_RETRY_BASE_MS = 200;
const STOP_RETRY_CAP_MS = 1_000;
export const RECORDER_DECLINER_REMOVAL_TIMEOUT_MS = 10_000;

export interface ZoneRecorderDeps {
  db: Db;
  recorder: Recorder;
  bus: RecordingBusPublisher;
  log: Logger;
  now: () => number;
  runtimes: Pick<SpaceRuntimes, "emit">;
  removals: Pick<MediaRemovals, "confirmRoomRemovals">;
  retry: BusRetryOptions;
  onProcessing: (recordingId: string) => void;
}

export function createZoneRecorder({
  db,
  recorder,
  bus,
  log,
  now,
  runtimes,
  removals,
  retry,
  onProcessing,
}: ZoneRecorderDeps) {
  const queue = createSerialQueue();
  const abandoned = new Set<string>();

  const stopEgress = async (recordingId: string, egressId: string): Promise<boolean> => {
    for (let attempt = 0; attempt < STOP_ATTEMPTS; attempt++) {
      try {
        await recorder.stop(egressId);
        return true;
      } catch {
        if (attempt + 1 < STOP_ATTEMPTS)
          await retry.retrySleep(
            fullJitterDelay(attempt, {
              baseMs: STOP_RETRY_BASE_MS,
              capMs: STOP_RETRY_CAP_MS,
              random: retry.random,
            }),
          );
      }
    }
    log.error(
      `Recorder.stop failed after ${STOP_ATTEMPTS} attempts for recording ${recordingId}, egress ${egressId}. Check whether egress is still running and inspect the MP4 for partial output.`,
    );
    return false;
  };

  const abandon = (rt: SpaceRuntime, recordingId: string) => {
    const t = now();
    runtimes.emit(rt, rt.sim.finishRecording(recordingId, "failed", t), t);
  };

  const request = async (rt: SpaceRuntime, fact: Extract<RecordingFact, { kind: "recording_requested" }>) => {
    try {
      await insertPendingRecording(
        { db },
        {
          id: fact.recordingId,
          spaceId: rt.spaceId,
          zoneId: fact.zoneId,
          spaceItemId: fact.spaceItemId,
          startedBy: fact.byUserId,
          objectKey: fact.objectKey,
        },
      );
    } catch (error) {
      log.error(`failed to insert recording ${fact.recordingId}`, error);
      abandoned.add(fact.recordingId);
      abandon(rt, fact.recordingId);
    }
  };

  const cancel = async (fact: Extract<RecordingFact, { kind: "recording_cancelled" }>) => {
    if (abandoned.delete(fact.recordingId)) return;
    try {
      await cancelPendingRecording({ db }, { id: fact.recordingId, reason: fact.reason });
    } catch (error) {
      log.error(`failed to cancel recording ${fact.recordingId}`, error);
    }
  };

  const failStart = async (rt: SpaceRuntime, recordingId: string) => {
    try {
      await failRecordingStart({ db }, { id: recordingId });
    } catch (error) {
      log.error(`failed to mark recording ${recordingId} as failed`, error);
    }
    abandon(rt, recordingId);
  };

  const cancelStarting = async (rt: SpaceRuntime, recordingId: string, egressId?: string) => {
    const reason = rt.sim.recordingStartCancellation(recordingId);
    if (!reason) return false;
    try {
      if (egressId) {
        const endedAt = new Date(now());
        if (await stopEgress(recordingId, egressId)) {
          await cancelUnannouncedRecordingStart({ db }, { id: recordingId, egressId, reason, endedAt });
        } else {
          await markUnannouncedRecordingProcessing(
            { db },
            { id: recordingId, egressId, reason, startedAt: endedAt, endedAt },
          );
          onProcessing(recordingId);
        }
      } else {
        await cancelPendingRecording({ db }, { id: recordingId, reason });
      }
    } catch (error) {
      onProcessing(recordingId);
      log.error(`failed to cancel unannounced recording ${recordingId}`, error);
    }
    const t = now();
    runtimes.emit(rt, rt.sim.finishRecording(recordingId, reason, t), t);
    return true;
  };

  const start = async (
    rt: SpaceRuntime,
    fact: Extract<RecordingFact, { kind: "recording_start_requested" }>,
  ) => {
    if (abandoned.delete(fact.recordingId)) return;
    if (rt.sim.recordingStartCancellation(fact.recordingId)) {
      await cancelStarting(rt, fact.recordingId);
      return;
    }
    const decliners = rt.sim.recordingDeclinerUserIds(fact.recordingId);
    const removed = await removals.confirmRoomRemovals(
      `zone-${fact.zoneId}`,
      decliners,
      RECORDER_DECLINER_REMOVAL_TIMEOUT_MS,
    );
    if (await cancelStarting(rt, fact.recordingId)) return;
    if (!removed) {
      log.error(`zone media removal was not confirmed for recording ${fact.recordingId}`);
      return failStart(rt, fact.recordingId);
    }
    let egressId: string;
    try {
      ({ egressId } = await recorder.startZoneRecording({
        mediaRoom: `zone-${fact.zoneId}`,
        objectKey: fact.objectKey,
      }));
    } catch (error) {
      if (await cancelStarting(rt, fact.recordingId)) return;
      log.error(`egress did not start for recording ${fact.recordingId}`, error);
      return failStart(rt, fact.recordingId);
    }
    if (await cancelStarting(rt, fact.recordingId, egressId)) return;
    const startedAt = now();
    try {
      const marked = await markRecordingStarted(
        { db },
        { id: fact.recordingId, egressId, startedAt: new Date(startedAt) },
      );
      if (!marked) throw new Error("recording row is no longer pending");
    } catch (error) {
      if (await cancelStarting(rt, fact.recordingId, egressId)) return;
      log.error(`failed to store the start of recording ${fact.recordingId}`, error);
      if (!(await stopEgress(fact.recordingId, egressId))) {
        const at = new Date(now());
        try {
          await markUnannouncedRecordingProcessing(
            { db },
            { id: fact.recordingId, egressId, reason: "failed", startedAt: at, endedAt: at },
          );
          onProcessing(fact.recordingId);
        } catch (markError) {
          onProcessing(fact.recordingId);
          log.error(
            `failed to preserve unconfirmed egress ${egressId} for recording ${fact.recordingId}`,
            markError,
          );
        }
      }
      return failStart(rt, fact.recordingId);
    }
    if (rt.sim.recordingStartCancellation(fact.recordingId)) {
      await cancelStarting(rt, fact.recordingId, egressId);
      return;
    }
    runtimes.emit(
      rt,
      rt.sim.recordingStarted(fact.recordingId, { egressId, startedAt }, startedAt),
      startedAt,
    );
    await bus.started({
      spaceId: rt.spaceId,
      recordingId: fact.recordingId,
      zoneId: fact.zoneId,
      spaceItemId: fact.spaceItemId,
      startedBy: fact.byUserId,
      t: startedAt,
    });
  };

  const stop = async (
    rt: SpaceRuntime,
    fact: Extract<RecordingFact, { kind: "recording_stop_requested" }>,
  ) => {
    await stopEgress(fact.recordingId, fact.egressId);
    const endedAt = now();
    let reason: Parameters<typeof rt.sim.finishRecording>[1] = fact.reason;
    let applied = false;
    try {
      const stopped = await markRecordingStopped(
        { db },
        { id: fact.recordingId, endedAt: new Date(endedAt), reason: fact.reason },
      );
      applied = stopped.applied;
      if (stopped.applied) onProcessing(fact.recordingId);
      if (!stopped.applied && stopped.endReason) reason = stopped.endReason;
    } catch (error) {
      onProcessing(fact.recordingId);
      log.error(`failed to store the stop of recording ${fact.recordingId}`, error);
    }
    runtimes.emit(rt, rt.sim.finishRecording(fact.recordingId, reason, endedAt), endedAt);
    if (applied)
      await bus.stopped({
        spaceId: rt.spaceId,
        recordingId: fact.recordingId,
        zoneId: fact.zoneId,
        reason: fact.reason,
        byUserId: fact.byUserId,
        t: endedAt,
      });
  };

  const process = (rt: SpaceRuntime, fact: RecordingFact): Promise<void> => {
    switch (fact.kind) {
      case "recording_requested":
        return request(rt, fact);
      case "recording_cancelled":
        return cancel(fact);
      case "recording_start_requested":
        return start(rt, fact);
      case "recording_stop_requested":
        return stop(rt, fact);
    }
  };

  const handle = (rt: SpaceRuntime, facts: readonly RecordingFact[]) => {
    for (const fact of facts)
      void queue
        .run(fact.spaceItemId, () => process(rt, fact))
        .catch((error) => log.error(`recording ${fact.kind} failed for ${fact.recordingId}`, error));
  };

  const recoverStale = async (): Promise<number> => {
    const live = await listLiveRecordings({ db });
    for (const rec of live) {
      if (rec.status === "pending") {
        if (!rec.egressId) {
          await cancelPendingRecording({ db }, { id: rec.id, reason: "expired" });
          continue;
        }
        const at = new Date(now());
        if (await stopEgress(rec.id, rec.egressId))
          await cancelUnannouncedRecordingStart(
            { db },
            { id: rec.id, egressId: rec.egressId, reason: "emptied", endedAt: at },
          );
        else
          await markUnannouncedRecordingProcessing(
            { db },
            { id: rec.id, egressId: rec.egressId, reason: "emptied", startedAt: at, endedAt: at },
          ).then(() => onProcessing(rec.id));
        continue;
      }
      if (rec.egressId) await stopEgress(rec.id, rec.egressId);
      const endedAt = now();
      const stopped = await markRecordingStopped(
        { db },
        { id: rec.id, endedAt: new Date(endedAt), reason: "emptied" },
      );
      if (stopped.applied) {
        onProcessing(rec.id);
        await bus.stopped({
          spaceId: rec.spaceId,
          recordingId: rec.id,
          zoneId: rec.zoneId,
          reason: "emptied",
          byUserId: null,
          t: endedAt,
        });
      }
    }
    return live.length;
  };

  return { handle, recoverStale, serial: queue.run, idle: queue.idle };
}

export type ZoneRecorder = ReturnType<typeof createZoneRecorder>;
