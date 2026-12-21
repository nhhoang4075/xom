import { API_URL } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import {
  DEMO_RECORDING_VIDEO_URL,
  type DemoRecording,
  demoRecordings,
  removeDemoRecording,
} from "./recording-demo-fixtures.ts";

export type RecordingItem = DemoRecording;

const FAR_FUTURE_MS = 60 * 60_000;

export function recordingDemoActive(): boolean {
  return (
    process.env.NODE_ENV !== "production" &&
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).has("recordingDemo")
  );
}

export async function listRecordingItems(
  spaceId: string,
  cursor?: string,
): Promise<{ items: RecordingItem[]; nextCursor: string | null }> {
  if (recordingDemoActive()) return { items: demoRecordings(), nextCursor: null };
  const page = await api.listSpaceRecordings(spaceId, cursor);
  return {
    items: page.items.map((item) => ({ ...item, status: "ready" as const })),
    nextCursor: page.nextCursor,
  };
}

// TODO(spec/05 §8): playback needs its own short-lived inline URL; the download URL stands in until the contract names it.
export async function recordingPlaybackUrl(recordingId: string): Promise<{ url: string; expiresAt: string }> {
  if (recordingDemoActive())
    return { url: DEMO_RECORDING_VIDEO_URL, expiresAt: new Date(Date.now() + FAR_FUTURE_MS).toISOString() };
  return api.recordingDownloadUrl(recordingId);
}

export function isPlayableUrl(raw: string, expiresAt: string, origin: string, now = Date.now()): boolean {
  const url = new URL(raw, origin);
  const sameOrigin = url.origin === origin || url.origin === new URL(API_URL).origin;
  const secure = url.protocol === "https:" || (url.protocol === "http:" && sameOrigin);
  return secure && Date.parse(expiresAt) > now;
}

export async function removeRecording(recordingId: string): Promise<void> {
  if (recordingDemoActive()) {
    removeDemoRecording(recordingId);
    return;
  }
  await api.deleteRecording(recordingId);
}
