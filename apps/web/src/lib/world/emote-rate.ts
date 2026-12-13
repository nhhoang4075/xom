export const EMOTE_MIN_INTERVAL_MS = 1000;

export function emoteSendAllowed(lastSentAt: number | null, now: number): boolean {
  return lastSentAt === null || now - lastSentAt >= EMOTE_MIN_INTERVAL_MS;
}
