import type { ZoneRecordingRequest } from "@xom/core/ports/recorder";
import { Id } from "@xom/protocol";

export function assertZoneRecording({ mediaRoom, objectKey }: ZoneRecordingRequest): string {
  if (!mediaRoom.startsWith("zone-") || !Id.safeParse(mediaRoom.slice(5)).success) {
    throw new Error("Recording requires a zone media room");
  }
  const [, spaceId, recordingId] = /^spaces\/([^/]+)\/recordings\/([^/]+)\.mp4$/.exec(objectKey) ?? [];
  if (!recordingId || !Id.safeParse(spaceId).success || !Id.safeParse(recordingId).success) {
    throw new Error("Invalid recording object key");
  }
  return recordingId;
}
