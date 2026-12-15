import { Id } from "@xom/protocol";

export function isRecordingKey(spaceId: string, key: string): boolean {
  const prefix = `spaces/${spaceId}/recordings/`;
  return key.startsWith(prefix) && key.endsWith(".mp4") && Id.safeParse(key.slice(prefix.length, -4)).success;
}
