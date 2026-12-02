import { fullJitterDelay } from "@xom/core/rules/backoff";

export function reconnectDelay(
  attempt: number,
  opts: { retryAfterMs?: number | undefined; random?: () => number; baseMs?: number; capMs?: number } = {},
): number {
  const { random = Math.random, baseMs = 500, capMs = 30_000 } = opts;
  return Math.max(fullJitterDelay(attempt, { baseMs, capMs, random }), opts.retryAfterMs ?? 0);
}
