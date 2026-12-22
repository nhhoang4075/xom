import { RECORDING_CONSENT_MS, RECORDING_MAX_MS } from "@xom/protocol/realtime";

export interface PendingRecording {
  requestedAt: number;
  byUserId: string;
  answers: ReadonlyMap<string, boolean>;
}

export const RECORDING_EGRESS_CHECK_AFTER_MS = 120_000;
export const RECORDING_EGRESS_CHECK_EVERY_MS = 60_000;

export function recordingConsent(
  request: PendingRecording,
  occupants: ReadonlySet<string>,
  now: number,
): "pending" | "start" | "requester_left" | "emptied" {
  if (occupants.size === 0) return "emptied";
  if (!occupants.has(request.byUserId)) return "requester_left";
  if (now >= request.requestedAt + RECORDING_CONSENT_MS) return "start";
  for (const userId of occupants)
    if (userId !== request.byUserId && !request.answers.has(userId)) return "pending";
  return "start";
}

export function canEnterRecording(pending: boolean, answer: boolean | undefined): boolean {
  return pending ? answer !== false : answer === true;
}

export function recordingAutoStop(
  startedAt: number,
  occupants: ReadonlySet<string>,
  now: number,
): "emptied" | "time_limit" | null {
  if (occupants.size === 0) return "emptied";
  return now >= startedAt + RECORDING_MAX_MS ? "time_limit" : null;
}

export function recordingObjectKey(spaceId: string, recordingId: string): string {
  return `spaces/${spaceId}/recordings/${recordingId}.mp4`;
}
