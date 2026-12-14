import { describe, expect, test } from "bun:test";
import type { BusEvent, BusEventType } from "@xom/protocol/bus";
import { RedisEventBus, type RedisEventBusOptions } from "#src/index.ts";
import { focusEnded, until } from "./event-bus-contract.ts";
import { TEST_REDIS_URL, useTestRedis } from "./redis-support.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

if (TEST_REDIS_URL) {
  const { redis, namespace } = useTestRedis((ns) => [`${ns}:*`]);
  let streams = 0;
  const newBus = (options: RedisEventBusOptions = {}) => {
    const stream = `${namespace}:bus:${++streams}`;
    const bus = new RedisEventBus(redis, {
      stream,
      retryBaseMs: 20,
      retryCapMs: 100,
      blockMs: 50,
      exactTrim: true,
      onDeadLetter: () => {},
      onOverflow: () => {},
      ...options,
    });
    return { stream, bus };
  };
  const pendingCount = async (stream: string) =>
    ((await redis.client.xpending(stream, "worker")) as [number, ...unknown[]])[0];

  describe("RedisEventBus on Redis Streams", () => {
    test("acknowledges a level increase during the legacy World rollout and deduplicates later increases", async () => {
      const { stream, bus: legacy } = newBus();
      const { bus: upgraded } = newBus({ stream });
      const group = "world:world-1";
      const consumer = "world-1";
      const legacyTypes = [
        "focus.confirmed",
        "member.left",
        "zone.configured",
        "look.changed",
        "wallet.changed",
      ] as const satisfies readonly BusEventType[];
      const first: Extract<BusEvent, { type: "space.level_changed" }> = {
        busEventId: Bun.randomUUIDv7(),
        type: "space.level_changed",
        v: 1,
        t: Date.now(),
        spaceId: Bun.randomUUIDv7(),
        data: { spaceLevel: 2 },
      };
      const second = { ...first, busEventId: Bun.randomUUIDv7(), data: { spaceLevel: 3 as const } };
      const publishTwice = (busEvent: typeof first) =>
        Promise.all([
          upgraded.publish(busEvent, { deduplicate: true }),
          upgraded.publish(busEvent, { deduplicate: true }),
        ]);

      try {
        const legacyDeliveries: BusEvent[] = [];
        const oldHandle = await legacy.subscribe(
          { group, consumer, types: legacyTypes },
          async (busEvent) => {
            legacyDeliveries.push(busEvent);
          },
        );
        await publishTwice(first);
        const entries = await redis.client.xrange(stream, "-", "+");
        expect(entries).toHaveLength(1);
        const firstEntryId = entries[0]?.[0];
        if (!firstEntryId) throw new Error("The level increase did not reach the stream");
        await until(async () => {
          const [fields] = (await redis.client.xinfo("GROUPS", stream)) as (string | number)[][];
          const [pending] = (await redis.client.xpending(stream, group)) as [number, ...unknown[]];
          return fields?.[fields.indexOf("last-delivered-id") + 1] === firstEntryId && pending === 0;
        }, "legacy World to acknowledge the unsupported level increase");
        expect(legacyDeliveries).toEqual([]);
        expect(await redis.client.xlen(`${stream}:dead`)).toBe(0);
        await oldHandle.stop();

        const deliveries: BusEvent[] = [];
        await upgraded.subscribe(
          { group, consumer, types: [...legacyTypes, first.type] },
          async (busEvent) => {
            deliveries.push(busEvent);
          },
        );
        await publishTwice(second);
        await until(() => deliveries.length > 0, "upgraded World to receive the next level increase");
        expect(deliveries).toEqual([second]);
        expect(await redis.client.xlen(stream)).toBe(2);
      } finally {
        await Promise.all([legacy.close(), upgraded.close()]);
      }
    });

    test("publish does XADD with fields type and payload (payload = the whole BusEvent as JSON)", async () => {
      const { stream, bus } = newBus();
      const event = focusEnded();
      await bus.publish(event);
      const [entry] = await redis.client.xrange(stream, "-", "+");
      expect(entry?.[1]).toEqual(["type", "focus.ended", "payload", JSON.stringify(event)]);
    });

    test("an unsuccessful stream append leaves the bus event available to publish", async () => {
      const { stream, bus } = newBus();
      const event = focusEnded();
      await redis.client.set(stream, "not a stream");
      await expect(bus.publish(event, { deduplicate: true })).rejects.toThrow("WRONGTYPE");
      await redis.client.del(stream);
      await bus.publish(event, { deduplicate: true });
      expect(await redis.client.xlen(stream)).toBe(1);
    });

    test("a stable caller key deduplicates retry envelopes with new event IDs", async () => {
      const { stream, bus } = newBus();
      const event = focusEnded();
      const retry = { ...event, busEventId: Bun.randomUUIDv7() };
      const deduplicationKey = `focus-confirm:${Bun.randomUUIDv7()}:${Bun.randomUUIDv7()}`;

      await bus.publish(event, { deduplicate: true, deduplicationKey });
      await bus.publish(retry, { deduplicate: true, deduplicationKey });

      expect(await redis.client.xlen(stream)).toBe(1);
    });

    test("an event whose handler failed stays pending until a retry succeeds, then it is acked", async () => {
      const { stream, bus } = newBus({ retryBaseMs: 300, retryCapMs: 600, random: () => 0.99 });
      let calls = 0;
      const h = await bus.subscribe({ group: "worker", consumer: "worker-1" }, async () => {
        if (++calls === 1) throw new Error("boom");
      });
      await bus.publish(focusEnded());
      await until(() => calls === 1, "first call");
      await wait(20);
      expect(await pendingCount(stream)).toBe(1);
      await until(() => calls === 2, "retry");
      await wait(40);
      expect(await pendingCount(stream)).toBe(0);
      await h.stop();
    });

    test("the retry delay counts from the failure, not from the delivery", async () => {
      const { bus } = newBus({ retryBaseMs: 150, retryCapMs: 300, random: () => 1 });
      const times: number[] = [];
      const h = await bus.subscribe({ group: "worker", consumer: "worker-1" }, async () => {
        times.push(Date.now());
        if (times.length === 1) {
          await wait(200);
          throw new Error("boom");
        }
      });
      await bus.publish(focusEnded());
      await until(() => times.length === 2, "redelivered", 3000);
      const failedAt = (times[0] ?? 0) + 200;
      expect((times[1] ?? 0) - failedAt).toBeGreaterThanOrEqual(140);
      await h.stop();
    });

    test("an event left pending by a consumer that died is taken over by another consumer of the group", async () => {
      const { stream, bus } = newBus();
      await bus.publish(focusEnded());
      await redis.client.xgroup("CREATE", stream, "worker", "0");
      await redis.client.xreadgroup("GROUP", "worker", "dead-1", "COUNT", 1, "STREAMS", stream, ">");
      const got: string[] = [];
      const h = await bus.subscribe(
        { group: "worker", consumer: "worker-2" },
        async (e) => void got.push(e.type),
      );
      await until(() => got.length === 1, "taken over");
      await h.stop();
    });

    test("stop() cuts a blocked read at once instead of waiting for blockMs", async () => {
      const { bus } = newBus({ blockMs: 5000 });
      const h = await bus.subscribe({ group: "worker", consumer: "worker-1" }, async () => {});
      await wait(100);
      const started = Date.now();
      await h.stop();
      expect(Date.now() - started).toBeLessThan(1000);
    });

    test("a second subscribe with the same group and consumer is refused until the first stops", async () => {
      const { bus } = newBus();
      const h = await bus.subscribe({ group: "worker", consumer: "worker-1" }, async () => {});
      await expect(bus.subscribe({ group: "worker", consumer: "worker-1" }, async () => {})).rejects.toThrow(
        "already exists",
      );
      await h.stop();
      await (await bus.subscribe({ group: "worker", consumer: "worker-1" }, async () => {})).stop();
    });

    test("close() stops every subscription", async () => {
      const { bus } = newBus();
      await bus.subscribe({ group: "worker", consumer: "worker-1" }, async () => {});
      await bus.subscribe({ group: "world", consumer: "world-1" }, async () => {});
      await bus.close();
      await bus.close();
    });

    const DAY = 86_400_000;
    const rawAdd = (stream: string, t: number, type = "focus.ended") =>
      redis.client.xadd(stream, `${t}-0`, "type", type, "payload", JSON.stringify(focusEnded()));
    const types = async (stream: string) => (await redis.client.xrange(stream, "-", "+")).map((e) => e[1][1]);
    const deadEntries = async (stream: string) =>
      (await redis.client.xrange(`${stream}:dead`, "-", "+")).map(([, flat]) => {
        const o: Record<string, string> = {};
        for (let i = 0; i + 1 < flat.length; i += 2) o[flat[i] as string] = flat[i + 1] as string;
        return o;
      });
    const alwaysThrow = async () => {
      throw new Error("boom");
    };

    describe("retention by age and the safety ceiling", () => {
      test("with the default 7 days, an event older than 7 days is trimmed on publish and a younger one stays", async () => {
        const { stream, bus } = newBus();
        const now = Date.now();
        await rawAdd(stream, now - 8 * DAY, "zone.entered");
        await rawAdd(stream, now - 6 * DAY, "zone.left");
        await bus.publish(focusEnded());
        expect(await types(stream)).toEqual(["zone.left", "focus.ended"]);
      });

      test("with a retention of 2 s, the 5 s old event goes and the 0.5 s old one stays", async () => {
        const { stream, bus } = newBus({ retentionMs: 2000 });
        const now = Date.now();
        await rawAdd(stream, now - 5000, "zone.entered");
        await rawAdd(stream, now - 500, "zone.left");
        await bus.publish(focusEnded());
        expect(await types(stream)).toEqual(["zone.left", "focus.ended"]);
      });

      test("age retention does not depend on the stream length (no MAXLEN cut below the ceiling)", async () => {
        const { stream, bus } = newBus();
        for (let i = 0; i < 30; i++) await bus.publish(focusEnded());
        expect(await redis.client.xlen(stream)).toBe(30);
      });

      test("the ceiling trims to maxEntries and warns with the number of entries lost", async () => {
        const warnings: { removed: number; maxEntries: number; length: number }[] = [];
        const { stream, bus } = newBus({
          maxEntries: 5,
          overflowWarnIntervalMs: 0,
          onOverflow: (info) => void warnings.push(info),
        });
        for (let i = 0; i < 5; i++) await bus.publish(focusEnded());
        expect(warnings).toEqual([]);
        for (let i = 0; i < 3; i++) await bus.publish(focusEnded());
        expect(await redis.client.xlen(stream)).toBe(5);
        expect(warnings.reduce((n, w) => n + w.removed, 0)).toBe(3);
        expect(warnings.every((w) => w.maxEntries === 5 && w.length === 5)).toBe(true);
      });

      test("warnings are throttled and the entries lost in between are added up", async () => {
        const warnings: number[] = [];
        let clock = 1_000_000;
        const { bus } = newBus({
          maxEntries: 2,
          overflowWarnIntervalMs: 60_000,
          now: () => clock,
          retentionMs: 10 ** 15,
          onOverflow: (info) => void warnings.push(info.removed),
        });
        for (let i = 0; i < 5; i++) await bus.publish(focusEnded());
        expect(warnings).toEqual([1]);
        clock += 61_000;
        await bus.publish(focusEnded());
        expect(warnings).toEqual([1, 3]);
      });
    });

    describe("delivery limit and dead-letter", () => {
      test("a handler that always throws gets exactly 5 deliveries, then the entry sits in <stream>:dead with its fields and is acked", async () => {
        const dead: { deliveries: number; entryId: string }[] = [];
        const { stream, bus } = newBus({ onDeadLetter: (i) => void dead.push(i) });
        let calls = 0;
        const event = focusEnded();
        const h = await bus.subscribe({ group: "worker", consumer: "worker-1" }, async () => {
          calls++;
          throw new Error("boom: cannot reward");
        });
        const before = Date.now();
        await bus.publish(event);
        await until(() => dead.length === 1, "dead-lettered", 5000);
        await wait(400);
        expect(calls).toBe(5);
        const [entry] = await deadEntries(stream);
        expect(entry?.type).toBe("focus.ended");
        expect(entry?.payload).toBe(JSON.stringify(event));
        expect(entry?.error).toContain("boom: cannot reward");
        expect(entry?.deliveries).toBe("5");
        expect(Number(entry?.failedAt)).toBeGreaterThanOrEqual(before);
        expect(Number(entry?.failedAt)).toBeLessThanOrEqual(Date.now());
        expect(entry?.group).toBe("worker");
        expect(entry?.originalId).toBe(dead[0]?.entryId ?? "?");
        expect(dead[0]?.deliveries).toBe(5);
        expect(await pendingCount(stream)).toBe(0);
        expect(await redis.client.xlen(`${stream}:dead`)).toBe(1);
        await h.stop();
      });

      test("the delivery limit is configurable (maxDeliveries)", async () => {
        const { stream, bus } = newBus({ maxDeliveries: 2 });
        let calls = 0;
        const h = await bus.subscribe({ group: "worker", consumer: "worker-1" }, async () => {
          calls++;
          throw new Error("boom");
        });
        await bus.publish(focusEnded());
        await until(() => calls === 2, "2 deliveries");
        await wait(300);
        expect(calls).toBe(2);
        expect((await deadEntries(stream))[0]?.deliveries).toBe("2");
        await h.stop();
      });

      test("a handler that fails twice and then succeeds handles the event once, and nothing goes to the dead stream", async () => {
        const { stream, bus } = newBus();
        let calls = 0;
        let done = 0;
        const h = await bus.subscribe({ group: "worker", consumer: "worker-1" }, async () => {
          if (++calls <= 2) throw new Error("boom");
          done++;
        });
        await bus.publish(focusEnded());
        await until(() => done === 1, "third delivery succeeded", 3000);
        await wait(300);
        expect(calls).toBe(3);
        expect(done).toBe(1);
        expect(await redis.client.xlen(`${stream}:dead`)).toBe(0);
        expect(await pendingCount(stream)).toBe(0);
        await h.stop();
      });

      test("an unparsable payload takes the same road: 5 deliveries, then dead with the raw fields, handler never called", async () => {
        const { stream, bus } = newBus();
        await redis.client.xadd(stream, "*", "type", "focus.ended", "payload", "{not json");
        let calls = 0;
        const h = await bus.subscribe({ group: "worker", consumer: "worker-1" }, async () => void calls++);
        const start = Date.now();
        while ((await redis.client.xlen(`${stream}:dead`)) === 0) {
          if (Date.now() - start > 5000) throw new Error("timed out waiting for the dead entry");
          await wait(20);
        }
        const [entry] = await deadEntries(stream);
        expect(calls).toBe(0);
        expect(entry?.payload).toBe("{not json");
        expect(entry?.type).toBe("focus.ended");
        expect(entry?.deliveries).toBe("5");
        expect((entry?.error ?? "").length).toBeGreaterThan(0);
        expect(await pendingCount(stream)).toBe(0);
        await h.stop();
      });

      test("the error text in the dead entry is shortened", async () => {
        const { stream, bus } = newBus({ maxDeliveries: 1 });
        const h = await bus.subscribe({ group: "worker", consumer: "worker-1" }, async () => {
          throw new Error("x".repeat(5000));
        });
        await bus.publish(focusEnded());
        const start = Date.now();
        while ((await redis.client.xlen(`${stream}:dead`)) === 0) {
          if (Date.now() - start > 3000) throw new Error("timed out");
          await wait(20);
        }
        expect(((await deadEntries(stream))[0]?.error ?? "").length).toBeLessThanOrEqual(500);
        await h.stop();
      });

      test("events of other groups are untouched: a dead event of one group is still delivered to the other", async () => {
        const { stream, bus } = newBus();
        const got: string[] = [];
        const bad = await bus.subscribe({ group: "worker", consumer: "worker-1" }, alwaysThrow);
        const good = await bus.subscribe(
          { group: "world", consumer: "world-1" },
          async (e) => void got.push(e.type),
        );
        await bus.publish(focusEnded());
        await until(() => got.length === 1, "world got it");
        const start = Date.now();
        while ((await redis.client.xlen(`${stream}:dead`)) === 0) {
          if (Date.now() - start > 5000) throw new Error("timed out");
          await wait(20);
        }
        expect((await deadEntries(stream))[0]?.group).toBe("worker");
        await bad.stop();
        await good.stop();
      });
    });

    describe("full jitter backoff between deliveries", () => {
      type Row = [id: string, consumer: string, idle: number, deliveries: number];
      const pendingRow = async (stream: string) =>
        ((await redis.client.xpending(stream, "worker", "-", "+", 1)) as Row[])[0];

      const checkSchedule = async (opts: RedisEventBusOptions, random: number, expectedDelays: number[]) => {
        const cap = opts.retryCapMs as number;
        const { stream, bus } = newBus({ ...opts, random: () => random });
        let calls = 0;
        const h = await bus.subscribe({ group: "worker", consumer: "worker-1" }, async () => {
          calls++;
          throw new Error("boom");
        });
        await bus.publish(focusEnded());
        for (const [i, delay] of expectedDelays.entries()) {
          const k = i + 1;
          await until(() => calls === k, `delivery ${k}`, 5000);
          const wantIdle = cap - delay;
          let row = await pendingRow(stream);
          const start = Date.now();
          while ((row?.[2] ?? -1) < wantIdle) {
            if (Date.now() - start > 5000)
              throw new Error(`idle never reached ${wantIdle} after failure ${k}`);
            await wait(5);
            row = await pendingRow(stream);
          }
          expect(row?.[3]).toBe(k);
          expect(row?.[2]).toBeLessThan(wantIdle + 2000);
          if (delay > 0) {
            expect(calls).toBe(k);
            await redis.client.xclaim(
              stream,
              "worker",
              "worker-1",
              0,
              row?.[0] as string,
              "IDLE",
              cap,
              "JUSTID",
            );
          }
        }
        await h.stop();
      };

      test("random = 1: the delay after failure k is min(cap, base × 2^(k-1)): 1000, 2000, 4000, 8000 ms", async () => {
        await checkSchedule({ retryBaseMs: 1000, retryCapMs: 100_000 }, 1, [1000, 2000, 4000, 8000]);
      });

      test("the cap holds: base 1000, cap 3000 gives 1000, 2000, 3000, 3000 (not 4000, 8000)", async () => {
        await checkSchedule({ retryBaseMs: 1000, retryCapMs: 3000 }, 1, [1000, 2000, 3000, 3000]);
      });

      test("random = 0.5 halves the window: base 2000 gives 1000, 2000, 4000", async () => {
        await checkSchedule({ retryBaseMs: 2000, retryCapMs: 100_000 }, 0.5, [1000, 2000, 4000]);
      });

      test("random = 0: no wait at all, the 5 deliveries follow each other and the event is dead-lettered", async () => {
        const dead: number[] = [];
        const { bus } = newBus({
          retryBaseMs: 30_000,
          retryCapMs: 600_000,
          random: () => 0,
          onDeadLetter: (i) => void dead.push(i.deliveries),
        });
        let calls = 0;
        const h = await bus.subscribe({ group: "worker", consumer: "worker-1" }, async () => {
          calls++;
          throw new Error("boom");
        });
        await bus.publish(focusEnded());
        await until(() => dead.length === 1, "dead-lettered", 10_000);
        expect(calls).toBe(5);
        expect(dead).toEqual([5]);
        await h.stop();
      });

      test("with a real delay pending the event is not redelivered: base 600 s, random = 1, nothing comes back during 400 ms", async () => {
        const { stream, bus } = newBus({ retryBaseMs: 600_000, retryCapMs: 600_000, random: () => 1 });
        let calls = 0;
        const h = await bus.subscribe({ group: "worker", consumer: "worker-1" }, async () => {
          calls++;
          throw new Error("boom");
        });
        await bus.publish(focusEnded());
        await until(() => calls === 1, "first call");
        await wait(400);
        expect(calls).toBe(1);
        expect(await pendingCount(stream)).toBe(1);
        await h.stop();
      });
    });
  });
}
