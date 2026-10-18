/** Reconnect delay: exponential with jitter, capped; a server-provided retryAfterMs is a floor. */
export function reconnectDelay(
  attempt: number,
  opts: { retryAfterMs?: number | undefined; random?: () => number; baseMs?: number; capMs?: number } = {},
): number {
  const { random = Math.random, baseMs = 500, capMs = 15_000 } = opts;
  const exp = Math.min(capMs, baseMs * 2 ** Math.max(0, attempt));
  const jittered = Math.round(exp * (0.5 + random() / 2));
  return Math.max(jittered, opts.retryAfterMs ?? 0);
}
