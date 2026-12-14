import type { ZoneRecordingRequest } from "@xom/core/ports/recorder";
import { Id } from "@xom/protocol";

export function assertZoneRecording({ mediaRoom, objectKey }: ZoneRecordingRequest): void {
  if (!mediaRoom.startsWith("zone-") || !Id.safeParse(mediaRoom.slice(5)).success) {
    throw new Error("Recording requires a zone media room");
  }
  const match = /^spaces\/([^/]+)\/recordings\/([^/]+)\.mp4$/.exec(objectKey);
  if (!match || !Id.safeParse(match[1]).success || !Id.safeParse(match[2]).success) {
    throw new Error("Invalid recording object key");
  }
}
