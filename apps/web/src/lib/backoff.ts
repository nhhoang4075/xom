/**
 * Thời gian chờ (ms) trước lần nối lại WebSocket thứ `attempt`, theo `spec/04-realtime.md` §2: exponential backoff + full jitter, chờ ngẫu nhiên trong 0..min(30 giây, 500 ms × 2^attempt).
 * `retryAfterMs` do server báo (trong `connection:closing`) là mức sàn: không bao giờ chờ ít hơn.
 */
export function reconnectDelay(
  attempt: number,
  opts: { retryAfterMs?: number | undefined; random?: () => number; baseMs?: number; capMs?: number } = {},
): number {
  const { random = Math.random, baseMs = 500, capMs = 30_000 } = opts;
  const exp = Math.min(capMs, baseMs * 2 ** Math.max(0, attempt));
  const jittered = Math.round(exp * random());
  return Math.max(jittered, opts.retryAfterMs ?? 0);
}
