import type { Clock } from "@xom/core/ports/clock";
import type { PresenceRecord, PresenceStore } from "@xom/core/ports/presence-store";
import { wallClock } from "#src/clock/wall-clock.ts";

const PRESENCE_TTL_MS = 90_000;

type Entry = { presence: PresenceRecord; expiresAt: number };

export class MemoryPresenceStore implements PresenceStore {
  private readonly spaces = new Map<string, Map<string, Entry>>();

  constructor(private readonly clock: Clock = wallClock) {}

  async set(spaceId: string, userId: string, presence: PresenceRecord): Promise<void> {
    const users = this.spaces.get(spaceId) ?? new Map<string, Entry>();
    users.set(userId, {
      presence: structuredClone(presence),
      expiresAt: this.clock.now().getTime() + PRESENCE_TTL_MS,
    });
    this.spaces.set(spaceId, users);
  }

  async get(spaceId: string, userId: string): Promise<PresenceRecord | null> {
    const users = this.spaces.get(spaceId);
    const entry = users?.get(userId);
    if (!entry) return null;
    if (this.clock.now().getTime() >= entry.expiresAt) {
      users?.delete(userId);
      if (users?.size === 0) this.spaces.delete(spaceId);
      return null;
    }
    return structuredClone(entry.presence);
  }

  async getMany(spaceId: string, userIds: readonly string[]): Promise<Map<string, PresenceRecord>> {
    const found = new Map<string, PresenceRecord>();
    for (const userId of userIds) {
      const presence = await this.get(spaceId, userId);
      if (presence) found.set(userId, presence);
    }
    return found;
  }

  async delete(spaceId: string, userId: string): Promise<void> {
    const users = this.spaces.get(spaceId);
    users?.delete(userId);
    if (users?.size === 0) this.spaces.delete(spaceId);
  }
}
