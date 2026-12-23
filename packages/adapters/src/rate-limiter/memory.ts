import type { Clock } from "@xom/core/ports/clock";
import type { RateLimiter, RateLimitRequest, RateLimitResult } from "@xom/core/ports/rate-limiter";

type Entry = {
  count: number;
  resetAtMs: number;
  distinctSubjects?: Set<string>;
};

export class MemoryRateLimiter implements RateLimiter {
  private entries = new Map<string, Entry>();
  private lastCleanupMs = 0;

  constructor(private clock?: Clock) {}

  private nowMs(): number {
    return this.clock ? this.clock.now().getTime() : Date.now();
  }

  private cleanup(nowMs: number): void {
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

    let count: number;
    if (req.distinctSubject === undefined) {
      entry.count += req.cost ?? 1;
      count = entry.count;
    } else {
      entry.distinctSubjects ??= new Set();
      if (entry.distinctSubjects.has(req.distinctSubject)) {
        count = entry.distinctSubjects.size;
      } else if (entry.distinctSubjects.size >= req.limit) {
        count = req.limit + 1;
      } else {
        entry.distinctSubjects.add(req.distinctSubject);
        count = entry.distinctSubjects.size;
      }
    }

    const allowed = count <= req.limit;
    const remaining = Math.max(0, req.limit - count);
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

  clear(): void {
    this.entries.clear();
  }
}
