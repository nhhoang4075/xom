import type { RecordingDto } from "@xom/protocol";
import { API_URL } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";

export type RecordingItem = RecordingDto;

export async function listRecordingItems(
  spaceId: string,
  cursor?: string,
): Promise<{ items: RecordingItem[]; nextCursor: string | null }> {
  return api.listSpaceRecordings(spaceId, cursor);
}

export function isPlayableUrl(raw: string, expiresAt: string, origin: string, now = Date.now()): boolean {
  const url = new URL(raw, origin);
  const sameOrigin = url.origin === origin || url.origin === new URL(API_URL).origin;
  const secure = url.protocol === "https:" || (url.protocol === "http:" && sameOrigin);
  return secure && Date.parse(expiresAt) > now;
}

export async function removeRecording(recordingId: string): Promise<void> {
  await api.deleteRecording(recordingId);
}
