/**
 * Exponential backoff + full jitter (spec/04-realtime.md §2 "Nối lại"): chờ ngẫu nhiên trong 0..min(capMs, baseMs × 2^attempt).
 * `attempt` đếm từ 0 (lần thử lại đầu tiên); số âm xem như 0. `random` trả số trong [0, 1) (mặc định `Math.random`), tiêm được để test.
 * Dùng chung cho nối lại WebSocket (web) và giao lại event của EventBus (adapter Redis). Không có giá trị mặc định cho
 * `baseMs`/`capMs`: mỗi nơi dùng tự khai báo.
 */
export function fullJitterDelay(
  attempt: number,
  opts: { baseMs: number; capMs: number; random?: () => number },
): number {
  const { baseMs, capMs, random = Math.random } = opts;
  const exp = Math.min(capMs, baseMs * 2 ** Math.max(0, attempt));
  return Math.round(exp * random());
}
