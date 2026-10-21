import type { Clock } from "@xom/core/ports/clock";
import type { RateLimiter, RateLimitRequest, RateLimitResult } from "@xom/core/ports/rate-limiter";

type Entry = {
  count: number;
  resetAtMs: number;
};

/**
 * Adapter giới hạn tốc độ bằng bộ nhớ: dùng cho môi trường local và test (spec/05 §6).
 * Đếm theo fixed-window đồng bộ (khớp cách đánh số cửa sổ của Redis) kèm tự dọn dẹp định kỳ để tránh phình Map.
 */
export class MemoryRateLimiter implements RateLimiter {
  private entries = new Map<string, Entry>();
  private lastCleanupMs = 0;

  constructor(private clock?: Clock) {}

  private nowMs(): number {
    return this.clock ? this.clock.now().getTime() : Date.now();
  }

  private cleanup(nowMs: number): void {
    // Dọn dẹp tối đa 1 lần mỗi 10 giây nếu Map có dữ liệu
    if (nowMs - this.lastCleanupMs < 10_000 && this.entries.size < 500) return;
    this.lastCleanupMs = nowMs;
    for (const [k, v] of this.entries.entries()) {
      if (nowMs >= v.resetAtMs) {
        this.entries.delete(k);
      }
    }
  }

  async consume(req: RateLimitRequest): Promise<RateLimitResult> {
    const nowMs = this.nowMs();
    this.cleanup(nowMs);

    const cost = req.cost ?? 1;
    const windowMs = req.windowSeconds * 1000;
    const windowIndex = Math.floor(nowMs / windowMs);
    const windowKey = `${req.key}:${windowIndex}`;
    const resetAtMs = (windowIndex + 1) * windowMs;
    const resetSeconds = Math.max(1, Math.ceil((resetAtMs - nowMs) / 1000));

    let entry = this.entries.get(windowKey);
    if (!entry) {
      entry = { count: 0, resetAtMs };
      this.entries.set(windowKey, entry);
    }

    entry.count += cost;

    const allowed = entry.count <= req.limit;
    const remaining = Math.max(0, req.limit - entry.count);
    const retryAfterMs = allowed ? 0 : Math.max(1000, resetAtMs - nowMs);

    const policyHeader = `"${req.policyName}";q=${req.limit};w=${req.windowSeconds}`;
    const limitHeader = `"${req.policyName}";r=${remaining};t=${resetSeconds}`;

    return {
      allowed,
      limit: req.limit,
      remaining,
      resetSeconds,
      retryAfterMs,
      policyHeader,
      limitHeader,
    };
  }

  /** Xoá toàn bộ bộ đếm (cho test). */
  clear(): void {
    this.entries.clear();
  }
}
