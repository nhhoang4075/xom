import type { RewardCapStore } from "@xom/core/ports/reward-cap-store";
import type { Closable } from "#src/create-adapters.ts";
import type { SharedRedis } from "#src/redis/client.ts";

const ADD_WITH_TTL_LUA = `
local current = redis.call("INCRBY", KEYS[1], ARGV[1])
if redis.call("TTL", KEYS[1]) < 0 then
  redis.call("EXPIRE", KEYS[1], ARGV[2])
end
return current
`;

export class RedisRewardCapStore implements RewardCapStore, Closable {
  private readonly prefix: string;

  constructor(
    private readonly redis: SharedRedis,
    private readonly ownsRedis = false,
    namespace = "",
  ) {
    this.prefix = namespace ? `${namespace}:` : "";
  }

  private fullKey(key: string): string {
    return `${this.prefix}${key}`;
  }

  async get(key: string): Promise<number> {
    const raw = await this.redis.client.get(this.fullKey(key));
    if (raw === null) return 0;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  async add(key: string, delta: number, ttlSeconds: number): Promise<number> {
    const res = await this.redis.client.eval(
      ADD_WITH_TTL_LUA,
      1,
      this.fullKey(key),
      String(delta),
      String(ttlSeconds),
    );
    return Number(res);
  }

  async close(): Promise<void> {
    if (this.ownsRedis) await this.redis.close();
  }
}
