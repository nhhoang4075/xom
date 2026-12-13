import type { Clock } from "@xom/core/ports/clock";
import type {
  CalculateCappedCoins,
  RewardCapCounter,
  RewardCapEntry,
  RewardCapReservation,
  RewardCapStore,
} from "@xom/core/ports/reward-cap-store";
import { wallClock } from "#src/clock/wall-clock.ts";

interface CapEntry {
  value: number;
  expiresAtMs: number;
}

export class MemoryRewardCapStore implements RewardCapStore {
  private readonly entries = new Map<string, CapEntry>();
  private pruneAtMs = 0;

  constructor(private readonly clock: Clock = wallClock) {}

  private activeEntry(key: string, now: number): CapEntry | undefined {
    const entry = this.entries.get(key);
    if (entry && now >= entry.expiresAtMs) {
      this.entries.delete(key);
      return;
    }
    return entry;
  }

  async get(key: string): Promise<number> {
    return this.activeEntry(key, this.clock.now().getTime())?.value ?? 0;
  }

  async add(key: string, delta: number, ttlSeconds: number): Promise<number> {
    const now = this.clock.now().getTime();
    const value = (this.activeEntry(key, now)?.value ?? 0) + delta;
    this.write({ key, ttlSeconds }, value, now);
    return value;
  }

  private write({ key, ttlSeconds }: RewardCapEntry, value: number, now: number): void {
    const active = this.activeEntry(key, now);
    this.entries.set(key, {
      value,
      expiresAtMs: active ? active.expiresAtMs : now + ttlSeconds * 1000,
    });
  }

  private readCounter(counter: RewardCapCounter, now: number): number {
    const primary = this.activeEntry(counter.key, now);
    const retained = counter.retained && this.activeEntry(counter.retained.key, now);
    return primary?.value ?? retained?.value ?? 0;
  }

  private writeCounter(counter: RewardCapCounter, value: number, now: number): void {
    const retained = counter.retained && this.activeEntry(counter.retained.key, now);
    if (!retained || this.activeEntry(counter.key, now)) this.write(counter, value, now);
    if (counter.retained) this.write(counter.retained, value, now);
  }

  async readReceipt(key: string): Promise<number | null> {
    return this.activeEntry(key, this.clock.now().getTime())?.value ?? null;
  }

  async reserve(
    { receipt, count, coins, expiresAtMs }: RewardCapReservation,
    calculate: CalculateCappedCoins,
  ): Promise<{ coins: number; replayed: boolean } | null> {
    const now = this.clock.now().getTime();
    if (expiresAtMs !== undefined && now >= expiresAtMs) return null;
    if (now >= this.pruneAtMs) {
      for (const [key, entry] of this.entries) {
        if (now >= entry.expiresAtMs) this.entries.delete(key);
      }
      this.pruneAtMs = now + 60_000;
    }
    const prior = this.activeEntry(receipt.key, now);
    if (prior) return { coins: prior.value, replayed: true };

    const usedCount = count ? this.readCounter(count, now) : 0;
    const earnedCoins = coins ? this.readCounter(coins, now) : 0;
    const cappedCoins = calculate(usedCount, earnedCoins);
    if (cappedCoins > 0) {
      if (count) this.writeCounter(count, usedCount + 1, now);
      if (coins) this.writeCounter(coins, earnedCoins + cappedCoins, now);
    }
    this.write(receipt, cappedCoins, now);
    return { coins: cappedCoins, replayed: false };
  }
}
