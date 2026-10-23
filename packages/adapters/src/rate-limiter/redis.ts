import type { Clock } from "@xom/core/ports/clock";
import type { RateLimiter, RateLimitRequest, RateLimitResult } from "@xom/core/ports/rate-limiter";
import { systemClock } from "#src/clock/system.ts";
import type { SharedRedis } from "#src/redis/client.ts";

/**
 * Cộng `cost` vào bộ đếm rồi đặt hạn sống nếu key chưa có hạn, trong một lệnh Lua nên nguyên tử (không có khe giữa INCRBY và
 * PEXPIRE: tiến trình chết giữa chừng không để lại key sống mãi). Trả về số đếm mới.
 */
const CONSUME_SCRIPT = `
local count = redis.call('INCRBY', KEYS[1], ARGV[1])
if redis.call('PTTL', KEYS[1]) < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[2])
end
return count
`;

/** Thêm vào hạn sống của key để key không biến mất trước cuối cửa sổ khi đồng hồ các máy lệch nhau chút ít. */
const TTL_SLACK_MS = 1000;

/**
 * Rate limiter bằng Redis cho staging/production (spec/05 §6: "Đếm bằng Redis `ratelimit:{scope}:{id}:{window}`").
 * Cửa sổ cố định như {@link MemoryRateLimiter}: số cửa sổ = floor(now / windowMs), key `ratelimit:{req.key}:{số cửa sổ}`
 * (`req.key` đã gồm scope và id), hạn sống của key = phần còn lại của cửa sổ. Cộng và đặt hạn sống nguyên tử bằng Lua. Một lượt
 * bị chặn vẫn được tính vào bộ đếm, giống bản bộ nhớ. Header theo draft-ietf-httpapi-ratelimit-headers bản -11.
 */
export class RedisRateLimiter implements RateLimiter {
  constructor(
    private readonly redis: SharedRedis,
    private readonly clock: Clock = systemClock,
    private readonly ownsRedis = false,
  ) {}

  /** Đóng client dùng chung nếu limiter sở hữu nó (`ownsRedis`); không thì không làm gì (việc của {@link SharedRedis.close}). */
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
