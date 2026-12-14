import type {
  CalculateCappedCoins,
  RewardCapReservation,
  RewardCapStore,
} from "@xom/core/ports/reward-cap-store";
import type { Closable } from "#src/create-adapters.ts";
import type { SharedRedis } from "#src/redis/client.ts";

const ADD_WITH_TTL_LUA = `
local current = redis.call("INCRBY", KEYS[1], ARGV[1])
if redis.call("TTL", KEYS[1]) < 0 then
  redis.call("EXPIRE", KEYS[1], ARGV[2])
end
return current
`;

const RESERVE_CAP_LUA = `
local expiresAt = tonumber(ARGV[9])
if expiresAt then
  local now = redis.call("TIME")
  if tonumber(now[1]) * 1000 + math.floor(tonumber(now[2]) / 1000) >= expiresAt then return {} end
end
local receipt = redis.call("GET", KEYS[1])
if receipt then return {tonumber(receipt), 1} end

local countTtl = tonumber(ARGV[5])
local coinsTtl = tonumber(ARGV[6])
local function read(key, retainedKey, ttl)
  if ttl == 0 then return 0 end
  return tonumber(redis.call("GET", key) or redis.call("GET", retainedKey) or "0")
end
local count = read(KEYS[2], KEYS[4], countTtl)
local coins = read(KEYS[3], KEYS[5], coinsTtl)
if count ~= tonumber(ARGV[1]) or coins ~= tonumber(ARGV[2]) then
  return nil
end

local function write(key, value, ttl)
  redis.call("SET", key, value, "KEEPTTL")
  if redis.call("TTL", key) < 0 then redis.call("EXPIRE", key, ttl) end
end
local function writeCounter(key, retainedKey, value, ttl, retainedTtl)
  if ttl == 0 then return end
  local retained = retainedTtl > 0 and redis.call("EXISTS", retainedKey) == 1
  if not retained or redis.call("EXISTS", key) == 1 then write(key, value, ttl) end
  if retainedTtl > 0 then write(retainedKey, value, retainedTtl) end
end
local capped = tonumber(ARGV[3])
if capped > 0 then
  writeCounter(KEYS[2], KEYS[4], count + 1, countTtl, tonumber(ARGV[7]))
  writeCounter(KEYS[3], KEYS[5], coins + capped, coinsTtl, tonumber(ARGV[8]))
end
redis.call("SET", KEYS[1], capped, "EX", ARGV[4])
return {capped, 0}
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

  async readReceipt(key: string): Promise<number | null> {
    const raw = await this.redis.client.get(this.fullKey(key));
    return raw === null ? null : Number(raw);
  }

  async reserve(
    { receipt, count, coins, expiresAtMs }: RewardCapReservation,
    calculate: CalculateCappedCoins,
  ): Promise<{ coins: number; replayed: boolean } | null> {
    const { client } = this.redis;
    const receiptKey = this.fullKey(receipt.key);
    const countKey = count ? this.fullKey(count.key) : receiptKey;
    const coinsKey = coins ? this.fullKey(coins.key) : receiptKey;
    const retainedCountKey = count?.retained ? this.fullKey(count.retained.key) : countKey;
    const retainedCoinsKey = coins?.retained ? this.fullKey(coins.retained.key) : coinsKey;
    for (;;) {
      const keys = [receiptKey, countKey, coinsKey, retainedCountKey, retainedCoinsKey];
      const [prior, rawCount, rawCoins, retainedCount, retainedCoins] = await client.mget(...keys);
      if (expiresAtMs === undefined && prior !== null && prior !== undefined) {
        return { coins: Number(prior), replayed: true };
      }

      const usedCount = Number(rawCount ?? retainedCount ?? 0);
      const earnedCoins = Number(rawCoins ?? retainedCoins ?? 0);
      const capped = calculate(usedCount, earnedCoins);
      const result = (await client.eval(
        RESERVE_CAP_LUA,
        keys.length,
        ...keys,
        usedCount,
        earnedCoins,
        capped,
        receipt.ttlSeconds,
        count?.ttlSeconds ?? 0,
        coins?.ttlSeconds ?? 0,
        count?.retained?.ttlSeconds ?? 0,
        coins?.retained?.ttlSeconds ?? 0,
        expiresAtMs ?? "",
      )) as [coins: number, replayed: number] | [] | null;
      if (result?.length === 0) return null;
      if (result) return { coins: result[0], replayed: result[1] === 1 };
    }
  }

  async close(): Promise<void> {
    if (this.ownsRedis) await this.redis.close();
  }
}
