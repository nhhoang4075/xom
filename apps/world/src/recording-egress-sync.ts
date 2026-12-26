import type { Db } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { finishRecordingEgress, loadRecordingForEgress } from "@xom/services";
import type { Logger } from "./logger.ts";
import type { RecordingBusPublisher } from "./recording-bus.ts";
import type { SpaceRuntimes } from "./space-registry.ts";
import type { ZoneRecorder } from "./zone-recorder.ts";

export interface RecordingEgressSyncDeps {
  db: Db;
  log: Logger;
  now: () => number;
  runtimes: Pick<SpaceRuntimes, "existing" | "emit">;
  zoneRecorder: Pick<ZoneRecorder, "serial">;
  bus: RecordingBusPublisher;
  onFinished?: (recordingId: string) => void;
}

export type EgressEnded = Extract<BusEvent, { type: "recording.egress_ended" }>["data"];

export type RecordingEgressFinisher = (ended: EgressEnded, source: string) => Promise<void>;

export function createRecordingEgressFinisher({
  db,
  log,
  now,
  runtimes,
  zoneRecorder,
  bus,
  onFinished,
}: RecordingEgressSyncDeps): RecordingEgressFinisher {
  return async (ended, source) => {
    const { recordingId, egressId, sizeBytes, durationMs } = ended;
    const hasFileMetrics = sizeBytes !== null && sizeBytes > 0 && durationMs !== null && durationMs > 0;
    const outcome = ended.outcome !== "failed" && !hasFileMetrics ? "failed" : ended.outcome;
    const row = await loadRecordingForEgress({ db }, recordingId);
    if (!row) {
      onFinished?.(recordingId);
      log.warn(`ignored ${source}: unknown recording ${recordingId}`);
      return;
    }
    await zoneRecorder.serial(row.spaceItemId, async () => {
      const at = now();
      const finish = await finishRecordingEgress(
        { db },
        {
          recordingId,
          egressId,
          outcome,
          sizeBytes: outcome === "failed" ? null : sizeBytes,
          durationMs: outcome === "failed" ? null : durationMs,
          at: new Date(at),
        },
      );
      if (finish.kind === "ignored") {
        if (finish.status !== "processing") onFinished?.(recordingId);
        log.info(`ignored ${source}: recording is ${finish.status}`);
        return;
      }
      onFinished?.(recordingId);
      if (!finish.endedByProvider) return;
      const reason = finish.endReason ?? "failed";
      const rt = await runtimes.existing(finish.spaceId);
      if (rt) runtimes.emit(rt, rt.sim.finishRecording(recordingId, reason, at), at);
      await bus.stopped({
        spaceId: finish.spaceId,
        recordingId,
        zoneId: finish.zoneId,
        reason,
        byUserId: null,
        t: at,
      });
    });
  };
}

export function createRecordingEgressSync(deps: RecordingEgressSyncDeps) {
  const finish = createRecordingEgressFinisher(deps);
  return async (event: BusEvent): Promise<void> => {
    if (event.type !== "recording.egress_ended") return;
    await finish(event.data, `recording.egress_ended ${event.busEventId}`);
  };
}
