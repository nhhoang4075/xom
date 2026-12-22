import type { Recorder } from "@xom/core/ports/recorder";
import { RECORDING_EGRESS_CHECK_AFTER_MS } from "@xom/core/rules";
import type { Db } from "@xom/db";
import { egressEndedData, listStaleProcessingRecordings } from "@xom/services";
import type { Logger } from "./logger.ts";
import type { RecordingEgressFinisher } from "./recording-egress-sync.ts";

export interface RecordingEgressCheckDeps {
  db: Db;
  log: Logger;
  now: () => number;
  recorder: Pick<Recorder, "getEgressStatus">;
  finish: RecordingEgressFinisher;
}

export function createRecordingEgressCheck({ db, log, now, recorder, finish }: RecordingEgressCheckDeps) {
  let running: Promise<number> | null = null;
  const run = async (): Promise<number> => {
    const stale = await listStaleProcessingRecordings(
      { db },
      { endedBefore: new Date(now() - RECORDING_EGRESS_CHECK_AFTER_MS) },
    );
    let finished = 0;
    for (const row of stale) {
      try {
        const report = await recorder.getEgressStatus(row.egressId);
        if (report.kind === "active") continue;
        await finish(egressEndedData(row, report), `egress check for ${row.id} (${row.egressId})`);
        finished++;
      } catch {
        log.warn(`egress check could not finish recording ${row.id}, egress ${row.egressId}`);
      }
    }
    return finished;
  };
  return (): Promise<number> => {
    running ??= run().finally(() => {
      running = null;
    });
    return running;
  };
}
