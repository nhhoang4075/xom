export const JOIN_REQUEST_RETRY_MS = 24 * 60 * 60 * 1000;

export function joinRequestRetryAfterMs(rejectedAt: number, now: number): number {
  return Math.max(0, rejectedAt + JOIN_REQUEST_RETRY_MS - now);
}
