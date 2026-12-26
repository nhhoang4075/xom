import { describe, expect, test } from "bun:test";
import type { PresenceRecord } from "@xom/core/ports/presence-store";
import { FakeClock } from "#src/clock/fake.ts";
import { createPresenceStore } from "#src/create-adapters.ts";
import { MemoryPresenceStore } from "#src/presence/memory.ts";
import { PRESENCE_TTL_SECONDS, RedisPresenceStore } from "#src/presence/redis.ts";
import type { SharedRedis } from "#src/redis/client.ts";

const presence = (state: PresenceRecord["state"]): PresenceRecord => ({
  state,
  connectedAt: 1_800_000_000_000,
});

describe("PresenceStore", () => {
  test("memory stores status changes and expires after 90 seconds from the latest refresh", async () => {
    const clock = new FakeClock(new Date(1_800_000_000_000));
    const store = new MemoryPresenceStore(clock);
    await store.set("space-1", "user-1", presence("online"));
    expect(await store.get("space-1", "user-1")).toEqual(presence("online"));

    clock.advance(30_000);
    await store.set("space-1", "user-1", presence("busy"));
    expect(await store.get("space-1", "user-1")).toEqual(presence("busy"));

    clock.advance(89_999);
    expect(await store.get("space-1", "user-1")).toEqual(presence("busy"));
    clock.advance(1);
    expect(await store.get("space-1", "user-1")).toBeNull();
  });

  test("Redis uses the per-space hash, refreshes its 90-second expiry, reads and deletes one field", async () => {
    const calls: unknown[][] = [];
    let raw: string | null = null;
    const client = {
      async hset(...args: unknown[]) {
        calls.push(["hset", ...args]);
        raw = String(args[2]);
      },
      async expire(...args: unknown[]) {
        calls.push(["expire", ...args]);
      },
      async hget(...args: unknown[]) {
        calls.push(["hget", ...args]);
        return raw;
      },
      async hdel(...args: unknown[]) {
        calls.push(["hdel", ...args]);
        raw = null;
      },
    };
    const redis = { client } as unknown as SharedRedis;
    const store = new RedisPresenceStore(redis);
    await store.set("space-1", "user-1", presence("busy"));
    expect(await store.get("space-1", "user-1")).toEqual(presence("busy"));
    await store.delete("space-1", "user-1");
    expect(await store.get("space-1", "user-1")).toBeNull();
    expect(PRESENCE_TTL_SECONDS).toBe(90);
    expect(calls).toEqual([
      ["hset", "presence:space-1", "user-1", JSON.stringify(presence("busy"))],
      ["expire", "presence:space-1", 90],
      ["hget", "presence:space-1", "user-1"],
      ["hdel", "presence:space-1", "user-1"],
      ["hget", "presence:space-1", "user-1"],
    ]);
  });

  test("both stores read several users at once and leave out the missing ones", async () => {
    const records = new Map([
      ["user-1", JSON.stringify(presence("online"))],
      ["user-3", "not json"],
    ]);
    const calls: unknown[][] = [];
    const client = {
      async hmget(...args: string[]) {
        calls.push(args);
        return args.slice(1).map((userId) => records.get(userId) ?? null);
      },
    };
    const redis = new RedisPresenceStore({ client } as unknown as SharedRedis);
    const memory = new MemoryPresenceStore(new FakeClock());
    await memory.set("space-1", "user-1", presence("online"));
    for (const store of [redis, memory]) {
      expect(await store.getMany("space-1", ["user-1", "user-2", "user-3"])).toEqual(
        new Map([["user-1", presence("online")]]),
      );
      expect(await store.getMany("space-1", [])).toEqual(new Map());
    }
    expect(calls).toEqual([["presence:space-1", "user-1", "user-2", "user-3"]]);
  });

  test("selects memory locally and requires Redis outside local environments", async () => {
    expect(createPresenceStore({ APP_ENV: "test" })).toBeInstanceOf(MemoryPresenceStore);
    expect(() => createPresenceStore({ APP_ENV: "production" })).toThrow("REDIS_URL");
    const store = createPresenceStore({ APP_ENV: "production", REDIS_URL: "redis://localhost:6379" });
    expect(store).toBeInstanceOf(RedisPresenceStore);
    await store.close?.();
  });
});
