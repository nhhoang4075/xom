import type { PresenceRecord, PresenceStore } from "@xom/core/ports/presence-store";
import { ACTIVITIES, PRESENCE_STATES } from "@xom/protocol/enums";
import type { SharedRedis } from "#src/redis/client.ts";

export const PRESENCE_TTL_SECONDS = 90;

export class RedisPresenceStore implements PresenceStore {
  constructor(
    private readonly redis: SharedRedis,
    private readonly ownsRedis = false,
  ) {}

  async set(spaceId: string, userId: string, presence: PresenceRecord): Promise<void> {
    const key = `presence:${spaceId}`;
    await this.redis.client.hset(key, userId, JSON.stringify(presence));
    await this.redis.client.expire(key, PRESENCE_TTL_SECONDS);
  }

  async get(spaceId: string, userId: string): Promise<PresenceRecord | null> {
    const raw = await this.redis.client.hget(`presence:${spaceId}`, userId);
    if (raw === null) return null;
    return parsePresenceRecord(raw);
  }

  async getMany(spaceId: string, userIds: readonly string[]): Promise<Map<string, PresenceRecord>> {
    const found = new Map<string, PresenceRecord>();
    if (userIds.length === 0) return found;
    const values = await this.redis.client.hmget(`presence:${spaceId}`, ...userIds);
    for (const [index, userId] of userIds.entries()) {
      const raw = values[index];
      const presence = raw ? parsePresenceRecord(raw) : null;
      if (presence) found.set(userId, presence);
    }
    return found;
  }

  async delete(spaceId: string, userId: string): Promise<void> {
    await this.redis.client.hdel(`presence:${spaceId}`, userId);
  }

  async close(): Promise<void> {
    if (this.ownsRedis) await this.redis.close();
  }
}

function parsePresenceRecord(raw: string): PresenceRecord | null {
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
    const record = value as Record<string, unknown>;
    if (
      typeof record.state !== "string" ||
      !PRESENCE_STATES.includes(record.state as (typeof PRESENCE_STATES)[number]) ||
      typeof record.connectedAt !== "number" ||
      !Number.isFinite(record.connectedAt)
    )
      return null;
    if (record.activity !== undefined && !ACTIVITIES.includes(record.activity as (typeof ACTIVITIES)[number]))
      return null;
    if (record.zoneId !== undefined && typeof record.zoneId !== "string") return null;
    return {
      state: record.state as PresenceRecord["state"],
      ...(record.activity !== undefined
        ? { activity: record.activity as NonNullable<PresenceRecord["activity"]> }
        : {}),
      ...(record.zoneId !== undefined ? { zoneId: record.zoneId } : {}),
      connectedAt: record.connectedAt,
    };
  } catch {
    return null;
  }
}
