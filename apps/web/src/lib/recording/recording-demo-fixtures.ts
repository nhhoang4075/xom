import type { RecordingDto } from "@xom/protocol";

export const DEMO_RECORDING_VIDEO_URL = "/demo/recording-sample.mp4";

const SPACE_ID = "0194ef12-9a6b-7b39-ae29-31e62581c26d";
const ZONE_ID = "0194ef12-9a6b-7b39-ae29-31e62581c26e";
const STARTER = {
  userId: "0194ef12-9a6b-7b39-ae29-31e62581c26f",
  handle: "bao",
  displayName: "Bảo",
  photoKey: null,
};

const minutes = (count: number) => count * 60_000;

function entry(
  index: number,
  zoneName: string,
  agoMs: number,
  durationMs: number,
  sizeBytes: number,
  status: "processing" | "ready",
) {
  const startedAt = Date.now() - agoMs;
  const endedAt = startedAt + durationMs;
  return {
    recordingId: `0194ef12-9a6b-7b39-ae29-31e62581c3${String(index).padStart(2, "0")}`,
    spaceId: SPACE_ID,
    zoneId: ZONE_ID,
    zoneName,
    startedBy: STARTER,
    startedAt: new Date(startedAt).toISOString(),
    endedAt: new Date(endedAt).toISOString(),
    durationMs,
    sizeBytes,
    expiresAt: new Date(endedAt + 30 * 24 * 60 * 60_000).toISOString(),
    status,
  };
}

// TODO(spec/05 §8): `status` is not in `RecordingDto` yet; the real field waits for the contract.
export type DemoRecording = RecordingDto & { status: "processing" | "ready" };

let rows: DemoRecording[] | null = null;

export function demoRecordings(): DemoRecording[] {
  rows ??= [
    entry(1, "Phòng họp B", minutes(4), minutes(18), 0, "processing"),
    entry(2, "Phòng họp A", minutes(60 * 3), minutes(42) + 10_000, 118_400_000, "ready"),
    entry(3, "Phòng họp B", minutes(60 * 27), minutes(9) + 32_000, 26_100_000, "ready"),
  ];
  return rows;
}

export function removeDemoRecording(recordingId: string): boolean {
  const before = demoRecordings().length;
  rows = demoRecordings().filter((row) => row.recordingId !== recordingId);
  return rows.length < before;
}
