import { RECORDING_CONSENT_MS, RECORDING_MAX_MS } from "@xom/protocol/realtime";

export interface PendingRecording {
  requestedAt: number;
  byUserId: string;
  answers: ReadonlyMap<string, boolean>;
}

export function recordingConsent(
  request: PendingRecording,
  occupants: ReadonlySet<string>,
  now: number,
): "pending" | "start" | "declined" | "expired" | "emptied" {
  let waiting = false;
  for (const userId of occupants) {
    const answer = request.answers.get(userId);
    if (answer === false) return "declined";
    if (userId !== request.byUserId && answer !== true) waiting = true;
  }

  if (now >= request.requestedAt + RECORDING_CONSENT_MS) return "expired";
  if (occupants.size === 0) return "emptied";

  return waiting ? "pending" : "start";
}

export function canEnterRecording(accepted: boolean | undefined): boolean {
  return accepted === true;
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
