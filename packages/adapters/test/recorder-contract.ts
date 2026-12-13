import { describe, expect, test } from "bun:test";
import type { Recorder, ZoneRecordingRequest } from "@xom/core/ports/recorder";

export const zoneRecording: ZoneRecordingRequest = {
  mediaRoom: "zone-01920000-0000-7000-8000-000000000001",
  objectKey:
    "spaces/01920000-0000-7000-8000-000000000002/recordings/01920000-0000-7000-8000-000000000003.mp4",
};

export function testRecorderContract(name: string, makeRecorder: () => Recorder) {
  describe(`Recorder contract: ${name}`, () => {
    test("returns an egress id that can stop the zone recording", async () => {
      const recorder = makeRecorder();
      const { egressId } = await recorder.startZoneRecording(zoneRecording);
      expect(egressId.trim()).not.toBe("");
      await recorder.stop(egressId);
    });

    test("rejects proximity rooms and malformed zone names", async () => {
      const recorder = makeRecorder();
      for (const mediaRoom of [zoneRecording.mediaRoom.replace("zone-", "space-"), "zone-invalid"]) {
        await expect(recorder.startZoneRecording({ ...zoneRecording, mediaRoom })).rejects.toThrow();
      }
    });

    test("only accepts the space's UUIDv7 recording MP4 key", async () => {
      const recorder = makeRecorder();
      const key = zoneRecording.objectKey;
      for (const objectKey of [
        key.replace("recordings", "files"),
        key.replace("recordings", "../recordings"),
        key.replace(".mp4", ".m3u8"),
        key.replace("003.mp4", "003.mp4/other.mp4"),
        key.replace("-7000-", "-4000-"),
        key.replace(/[^/]+\.mp4$/, "name.mp4"),
      ]) {
        await expect(recorder.startZoneRecording({ ...zoneRecording, objectKey })).rejects.toThrow();
      }
    });
  });
}
