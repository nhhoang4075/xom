import type { Recorder } from "@xom/core/ports/recorder";
import { RECORDING_EGRESS_CHECK_AFTER_MS } from "@xom/core/rules";
import type { ProcessingRecordingState } from "@xom/services";
import { egressEndedData } from "@xom/services";
import type { Logger } from "./logger.ts";
import type { RecordingEgressFinisher } from "./recording-egress-sync.ts";

export interface RecordingEgressCheckDeps {
  listProcessing: () => Promise<ProcessingRecordingState[]>;
  log: Logger;
  now: () => number;
  recorder: Pick<Recorder, "getEgressStatus">;
  finish: RecordingEgressFinisher;
  onProcessingChange?: (processing: boolean) => void;
}

export function createRecordingEgressCheck({
  listProcessing,
  log,
  now,
  recorder,
  finish,
  onProcessingChange,
}: RecordingEgressCheckDeps) {
  let running: Promise<number> | null = null;
  let generation = 0;
  let processingIds = new Set<string>();
  const changes = new Map<string, { generation: number; processing: boolean }>();

  const notify = (wasProcessing: boolean) => {
    const isProcessing = processingIds.size > 0;
    if (wasProcessing !== isProcessing) onProcessingChange?.(isProcessing);
  };

  const markProcessing = (recordingId: string) => {
    const wasProcessing = processingIds.size > 0;
    processingIds.add(recordingId);
    changes.set(recordingId, { generation: ++generation, processing: true });
    notify(wasProcessing);
  };

  const markFinished = (recordingId: string) => {
    const wasProcessing = processingIds.size > 0;
    processingIds.delete(recordingId);
    changes.set(recordingId, { generation: ++generation, processing: false });
    notify(wasProcessing);
  };

  const run = async (): Promise<number> => {
    const scanGeneration = generation;
    const rows = await listProcessing();
    const nextProcessingIds = new Set(rows.map((row) => row.id));
    for (const [recordingId, change] of changes) {
      if (change.generation > scanGeneration) {
        if (change.processing) nextProcessingIds.add(recordingId);
        else nextProcessingIds.delete(recordingId);
      }
      changes.delete(recordingId);
    }
    const wasProcessing = processingIds.size > 0;
    processingIds = nextProcessingIds;
    notify(wasProcessing);

    const endedBefore = now() - RECORDING_EGRESS_CHECK_AFTER_MS;
    let finished = 0;
    for (const row of rows) {
      if (!row.egressId || !row.endedAt || row.endedAt.getTime() > endedBefore) continue;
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

  return {
    run: (): Promise<number> => {
      running ??= run().finally(() => {
        running = null;
      });
      return running;
    },
    markProcessing,
    markFinished,
    hasProcessing: () => processingIds.size > 0,
  };
}
