export const UNSTUCK_COOLDOWN_MS = 10_000;

export function unstuckRetryAfterMs(lastAt: number | undefined, now: number): number {
  if (lastAt === undefined) return 0;
  return Math.max(0, UNSTUCK_COOLDOWN_MS - (now - lastAt));
}
