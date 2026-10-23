import { describe, expect, test } from "bun:test";
import { RedisEventBus, type RedisEventBusOptions } from "#src/index.ts";
import { focusEnded, until } from "./event-bus-contract.ts";
import { TEST_REDIS_URL, useTestRedis } from "./redis-support.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Behaviour that only exists on Redis Streams (the shared EventBus contract runs in adapters.test.ts). Needs TEST_REDIS_URL.
if (TEST_REDIS_URL) {
  const { redis, namespace } = useTestRedis((ns) => [`${ns}:*`]);
  let streams = 0;
  // Small numbers so tests are fast: retries within 0..20 ms (base 20, cap 100; the cap is also the XAUTOCLAIM min-idle), exact trimming.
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
    test("publish does XADD with fields type and payload (payload = the whole BusEvent as JSON)", async () => {
      const { stream, bus } = newBus();
      const event = focusEnded();
      await bus.publish(event);
      const [entry] = await redis.client.xrange(stream, "-", "+");
      expect(entry?.[1]).toEqual(["type", "focus.ended", "payload", JSON.stringify(event)]);
    });

    test("an event whose handler failed stays pending until a retry succeeds, then it is acked", async () => {
      const { stream, bus } = newBus();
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
      // random = 1: the first retry waits the whole window, min(cap 300, base 150 × 2^0) = 150 ms.
      const { bus } = newBus({ retryBaseMs: 150, retryCapMs: 300, random: () => 1 });
      const times: number[] = [];
      const h = await bus.subscribe({ group: "worker", consumer: "worker-1" }, async () => {
        times.push(Date.now());
        if (times.length === 1) {
          await wait(200); // slower than the 150 ms retry window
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
      await redis.client.xreadgroup("GROUP", "worker", "dead-1", "COUNT", 1, "STREAMS", stream, ">"); // read, never acked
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
      await wait(100); // the reader is now blocked in XREADGROUP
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

    // --- Decision 24/10/2026 (spec/_decisions.md): age retention + safety ceiling, 5 deliveries then dead-letter, full-jitter backoff ---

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
        await rawAdd(stream, now - 8 * DAY, "zone.entered"); // older than 7 days
        await rawAdd(stream, now - 6 * DAY, "zone.left"); // younger than 7 days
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
        expect(warnings).toEqual([]); // at the ceiling, not over it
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
        for (let i = 0; i < 5; i++) await bus.publish(focusEnded()); // 3 over the ceiling, same minute
        expect(warnings).toEqual([1]);
        clock += 61_000;
        await bus.publish(focusEnded());
        expect(warnings).toEqual([1, 3]); // 2 dropped silently-but-counted + 1 now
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
        await wait(400); // a 6th delivery would show up well within this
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
        expect(await pendingCount(stream)).toBe(0); // acked in the main stream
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
      test("with random = 1 the gaps follow min(cap, base × 2^(deliveries - 1)): 200, 400, 800 ms", async () => {
        const { bus } = newBus({ retryBaseMs: 200, retryCapMs: 800, random: () => 1 });
        const times: number[] = [];
        const h = await bus.subscribe({ group: "worker", consumer: "worker-1" }, async () => {
          times.push(Date.now());
          if (times.length < 4) throw new Error("boom");
        });
        await bus.publish(focusEnded());
        await until(() => times.length === 4, "4 deliveries", 8000);
        const gaps = times.slice(1).map((t, i) => t - (times[i] ?? 0));
        const want = [200, 400, 800];
        for (const [i, w] of want.entries()) {
          expect(gaps[i]).toBeGreaterThanOrEqual(w - 30);
          expect(gaps[i]).toBeLessThan(w + 450); // + up to one XREADGROUP block (50 ms) and scheduling noise
        }
        await h.stop();
      });

      test("the cap holds: with base 200 and cap 300 the third gap is 300 ms, not 800", async () => {
        const { bus } = newBus({ retryBaseMs: 200, retryCapMs: 300, random: () => 1 });
        const times: number[] = [];
        const h = await bus.subscribe({ group: "worker", consumer: "worker-1" }, async () => {
          times.push(Date.now());
          if (times.length < 4) throw new Error("boom");
        });
        await bus.publish(focusEnded());
        await until(() => times.length === 4, "4 deliveries", 8000);
        const gaps = times.slice(1).map((t, i) => t - (times[i] ?? 0));
        expect(gaps[2]).toBeGreaterThanOrEqual(270);
        expect(gaps[2]).toBeLessThan(750);
        await h.stop();
      });

      test("with random = 0 the retry is immediate (waits only for the next poll)", async () => {
        const { bus } = newBus({ retryBaseMs: 10_000, retryCapMs: 60_000, random: () => 0 });
        const times: number[] = [];
        const h = await bus.subscribe({ group: "worker", consumer: "worker-1" }, async () => {
          times.push(Date.now());
          if (times.length < 4) throw new Error("boom");
        });
        await bus.publish(focusEnded());
        await until(() => times.length === 4, "4 deliveries", 3000);
        await h.stop();
      });

      test("the schedule lives in the pending entry: its idle time is moved to cap - delay", async () => {
        // base 5 s, cap 10 s, random = 1: first failure => wait 5 s => idle is set to 10 s - 5 s = 5 s.
        const { stream, bus } = newBus({ retryBaseMs: 5000, retryCapMs: 10_000, random: () => 1 });
        let calls = 0;
        const h = await bus.subscribe({ group: "worker", consumer: "worker-1" }, async () => {
          calls++;
          throw new Error("boom");
        });
        await bus.publish(focusEnded());
        await until(() => calls === 1, "first call");
        await wait(100);
        const rows = (await redis.client.xpending(stream, "worker", "-", "+", 1)) as [
          string,
          string,
          number,
          number,
        ][];
        expect(rows[0]?.[3]).toBe(1); // delivery count is not raised by the idle shift (XCLAIM JUSTID)
        expect(rows[0]?.[2]).toBeGreaterThanOrEqual(4900);
        expect(rows[0]?.[2]).toBeLessThan(5600);
        await h.stop();
      });
    });
  });
}
