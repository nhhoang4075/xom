import type { Clock } from "@xom/core/ports/clock";
import type { RateLimiter, RateLimitRequest, RateLimitResult } from "@xom/core/ports/rate-limiter";
import { systemClock } from "#src/clock/wall-clock.ts";
import type { SharedRedis } from "#src/redis/client.ts";

const CONSUME_SCRIPT = `
local count = redis.call('INCRBY', KEYS[1], ARGV[1])
if redis.call('PTTL', KEYS[1]) < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[2])
end
return count
`;

const TTL_SLACK_MS = 1000;

export class RedisRateLimiter implements RateLimiter {
  constructor(
    private readonly redis: SharedRedis,
    private readonly clock: Clock = systemClock,
    private readonly ownsRedis = false,
  ) {}

  async close(): Promise<void> {
    if (this.ownsRedis) await this.redis.close();
  }

  async consume(req: RateLimitRequest): Promise<RateLimitResult> {
    const nowMs = this.clock.now().getTime();
    const cost = req.cost ?? 1;
    const windowMs = req.windowSeconds * 1000;
    const windowIndex = Math.floor(nowMs / windowMs);
    const resetAtMs = (windowIndex + 1) * windowMs;
    const resetSeconds = Math.max(1, Math.ceil((resetAtMs - nowMs) / 1000));

    const count = Number(
      await this.redis.client.eval(
        CONSUME_SCRIPT,
        1,
        `ratelimit:${req.key}:${windowIndex}`,
        cost,
        resetAtMs - nowMs + TTL_SLACK_MS,
      ),
    );

    const allowed = count <= req.limit;
    const remaining = Math.max(0, req.limit - count);
    return {
      allowed,
      limit: req.limit,
      remaining,
      resetSeconds,
      retryAfterMs: allowed ? 0 : Math.max(1000, resetAtMs - nowMs),
      policyHeader: `"${req.policyName}";q=${req.limit};w=${req.windowSeconds}`,
      limitHeader: `"${req.policyName}";r=${remaining};t=${resetSeconds}`,
    };
  }
}
