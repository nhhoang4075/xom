import type { Clock } from "@xom/core/ports/clock";
import type { RewardCapStore } from "@xom/core/ports/reward-cap-store";
import { wallClock } from "#src/clock/wall-clock.ts";

interface CapEntry {
  value: number;
  expiresAtMs: number;
}

export class MemoryRewardCapStore implements RewardCapStore {
  private readonly entries = new Map<string, CapEntry>();

  constructor(private readonly clock: Clock = wallClock) {}

  async get(key: string): Promise<number> {
    const entry = this.entries.get(key);
    if (!entry) return 0;
    if (this.clock.now().getTime() >= entry.expiresAtMs) {
      this.entries.delete(key);
      return 0;
    }
    return entry.value;
  }

  async add(key: string, delta: number, ttlSeconds: number): Promise<number> {
    const now = this.clock.now().getTime();
    const existing = this.entries.get(key);
    const active = existing && now < existing.expiresAtMs ? existing : null;
    const next = (active?.value ?? 0) + delta;
    this.entries.set(key, {
      value: next,
      expiresAtMs: active ? active.expiresAtMs : now + ttlSeconds * 1000,
    });
    return next;
  }
}
