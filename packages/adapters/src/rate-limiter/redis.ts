import type { RateLimiter, RateLimitRequest, RateLimitResult } from "@xom/core/ports/rate-limiter";

/**
 * Adapter giới hạn tốc độ bằng Redis (spec/05 §6).
 * Stub ban đầu cho production/staging trước khi tích hợp client Redis.
 */
export class RedisRateLimiter implements RateLimiter {
  constructor(public readonly redisUrl: string) {}

  async consume(_req: RateLimitRequest): Promise<RateLimitResult> {
    throw new Error("Redis RateLimiter is not connected yet");
  }
}
