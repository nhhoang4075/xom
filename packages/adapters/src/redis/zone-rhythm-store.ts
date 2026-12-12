import type { StoredZoneRhythm, ZoneRhythmStore } from "@xom/core/ports/zone-rhythm-store";
import type { SharedRedis } from "#src/redis/client.ts";

const KEY_PREFIX = "rhythm:";

export class RedisZoneRhythmStore implements ZoneRhythmStore {
  constructor(private readonly redis: SharedRedis) {}

  async load(zoneIds: readonly string[]): Promise<StoredZoneRhythm[]> {
    return (
      await Promise.all(
        zoneIds.map(async (zoneId) => {
          const key = `${KEY_PREFIX}${zoneId}`;
          const [fields, ttlMs] = await Promise.all([
            this.redis.client.hgetall(key),
            this.redis.client.pttl(key),
          ]);
          const rhythm = fields.rhythm;
          const startedAt = Number(fields.startedAt);
          if (
            (rhythm !== "25_5" && rhythm !== "50_10") ||
            !Number.isFinite(startedAt) ||
            !fields.startedBy ||
            ttlMs === -2
          ) {
            return null;
          }
          return {
            zoneId,
            rhythm,
            startedAt,
            startedBy: fields.startedBy,
            ttlMs: ttlMs < 0 ? null : ttlMs,
          } satisfies StoredZoneRhythm;
        }),
      )
    ).filter((value): value is StoredZoneRhythm => value !== null);
  }

  async save(value: Omit<StoredZoneRhythm, "ttlMs">, ttlMs: number | null): Promise<void> {
    const client = this.redis.client;
    const key = `${KEY_PREFIX}${value.zoneId}`;
    const transaction = client.multi().hset(key, {
      rhythm: value.rhythm,
      startedAt: String(value.startedAt),
      startedBy: value.startedBy,
    });
    if (ttlMs === null) transaction.persist(key);
    else transaction.pexpire(key, Math.max(1, Math.floor(ttlMs)));
    await transaction.exec();
  }

  async delete(zoneId: string): Promise<void> {
    await this.redis.client.del(`${KEY_PREFIX}${zoneId}`);
  }
}
