import { describe, expect, test } from "bun:test";
import { RECORDING_EGRESS_CHECK_AFTER_MS } from "@xom/core/rules";
import type { ProcessingRecordingState } from "@xom/services";
import { createRecordingEgressCheck } from "#src/recording-egress-check.ts";

const logger = { info() {}, warn() {}, error() {} };
const SPACE_ID = "018f0000-0000-7000-8000-000000000001";
const RECORDING_ID = "018f0000-0000-7000-8000-000000000002";

function processingRecording(endedAt: Date | null): ProcessingRecordingState {
  return {
    id: RECORDING_ID,
    spaceId: SPACE_ID,
    zoneId: "zone-1",
    objectKey: `spaces/${SPACE_ID}/recordings/${RECORDING_ID}.mp4`,
    endedAt,
    egressId: "egress-1",
  };
}

describe("recording egress check idle tracking", () => {
  test("keeps a young processing row tracked and goes idle when another writer finishes it", async () => {
    let rows: ProcessingRecordingState[] = [
      processingRecording(new Date(1_000_000 - RECORDING_EGRESS_CHECK_AFTER_MS + 1)),
    ];
    const changes: boolean[] = [];
    let statusChecks = 0;
    const check = createRecordingEgressCheck({
      listProcessing: async () => rows,
      log: logger,
      now: () => 1_000_000,
      recorder: {
        async getEgressStatus() {
          statusChecks++;
          return { egressId: "egress-1", roomName: "zone-zone-1", kind: "active" };
        },
      },
      finish: async () => {},
      onProcessingChange: (processing) => changes.push(processing),
    });

    await check.run();
    expect(check.hasProcessing()).toBe(true);
    expect(statusChecks).toBe(0);

    rows = [];
    await check.run();
    expect(check.hasProcessing()).toBe(false);
    expect(changes).toEqual([true, false]);
  });

  test("checks only rows older than the spec threshold and clears the completed row", async () => {
    const now = 1_000_000;
    const rows = [
      processingRecording(new Date(now - RECORDING_EGRESS_CHECK_AFTER_MS - 1)),
      {
        ...processingRecording(new Date(now - RECORDING_EGRESS_CHECK_AFTER_MS + 1)),
        id: "018f0000-0000-7000-8000-000000000003",
      },
    ];
    const checked: string[] = [];
    const finished: string[] = [];
    let check: ReturnType<typeof createRecordingEgressCheck>;
    check = createRecordingEgressCheck({
      listProcessing: async () => rows,
      log: logger,
      now: () => now,
      recorder: {
        async getEgressStatus(egressId) {
          checked.push(egressId);
          return {
            egressId,
            roomName: "zone-zone-1",
            kind: "failed",
          };
        },
      },
      finish: async (ended) => {
        finished.push(ended.recordingId);
        check.markFinished(ended.recordingId);
      },
    });

    expect(await check.run()).toBe(1);
    expect(checked).toEqual(["egress-1"]);
    expect(finished).toEqual([RECORDING_ID]);
    expect(check.hasProcessing()).toBe(true);
  });
});
