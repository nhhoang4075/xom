import type { Clock } from "@xom/core/ports/clock";
import type { RateLimiter, RateLimitRequest, RateLimitResult } from "@xom/core/ports/rate-limiter";
import { wallClock } from "#src/clock/wall-clock.ts";
import type { SharedRedis } from "#src/redis/client.ts";

const CONSUME_SCRIPT = `
local count = redis.call('INCRBY', KEYS[1], ARGV[1])
if redis.call('PTTL', KEYS[1]) < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[2])
end
return count
`;

const CONSUME_DISTINCT_SCRIPT = `
local count = redis.call('SCARD', KEYS[1])
if redis.call('SISMEMBER', KEYS[1], ARGV[1]) == 1 then
  if redis.call('PTTL', KEYS[1]) < 0 then
    redis.call('PEXPIRE', KEYS[1], ARGV[3])
  end
  return count
end
if count >= tonumber(ARGV[2]) then
  if redis.call('PTTL', KEYS[1]) < 0 then
    redis.call('PEXPIRE', KEYS[1], ARGV[3])
  end
  return tonumber(ARGV[2]) + 1
end
redis.call('SADD', KEYS[1], ARGV[1])
if redis.call('PTTL', KEYS[1]) < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[3])
end
return count + 1
`;

const TTL_SLACK_MS = 1000;

export class RedisRateLimiter implements RateLimiter {
  constructor(
    private readonly redis: SharedRedis,
    private readonly clock: Clock = wallClock,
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

    const redisKey = `ratelimit:${req.key}:${windowIndex}`;
    const ttlMs = resetAtMs - nowMs + TTL_SLACK_MS;
    const count = Number(
      req.distinctSubject === undefined
        ? await this.redis.client.eval(CONSUME_SCRIPT, 1, redisKey, cost, ttlMs)
        : await this.redis.client.eval(
            CONSUME_DISTINCT_SCRIPT,
            1,
            redisKey,
            req.distinctSubject,
            req.limit,
            ttlMs,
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
