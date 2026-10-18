/**
 * Thời gian chờ (ms) trước lần nối lại WebSocket thứ `attempt`: tăng gấp đôi theo cấp số nhân, có nhiễu ngẫu nhiên, bị chặn trên (mặc định 500 ms đến 15 giây).
 * `retryAfterMs` do server báo (trong `connection:closing`) là mức sàn: không bao giờ chờ ít hơn.
 */
export function reconnectDelay(
  attempt: number,
  opts: { retryAfterMs?: number | undefined; random?: () => number; baseMs?: number; capMs?: number } = {},
): number {
  const { random = Math.random, baseMs = 500, capMs = 15_000 } = opts;
  const exp = Math.min(capMs, baseMs * 2 ** Math.max(0, attempt));
  const jittered = Math.round(exp * (0.5 + random() / 2));
  return Math.max(jittered, opts.retryAfterMs ?? 0);
}
