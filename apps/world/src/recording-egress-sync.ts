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
}

export function createRecordingEgressSync({
  db,
  log,
  now,
  runtimes,
  zoneRecorder,
  bus,
}: RecordingEgressSyncDeps) {
  return async (event: BusEvent): Promise<void> => {
    if (event.type !== "recording.egress_ended") return;
    const { recordingId, egressId, outcome, sizeBytes, durationMs } = event.data;
    const row = await loadRecordingForEgress({ db }, recordingId);
    if (!row) {
      log.warn(`ignored recording.egress_ended ${event.busEventId}: unknown recording ${recordingId}`);
      return;
    }
    await zoneRecorder.serial(row.spaceItemId, async () => {
      const at = now();
      const finish = await finishRecordingEgress(
        { db },
        { recordingId, egressId, outcome, sizeBytes, durationMs, at: new Date(at) },
      );
      if (finish.kind === "ignored") {
        log.info(`ignored recording.egress_ended ${event.busEventId}: recording is ${finish.status}`);
        return;
      }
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
