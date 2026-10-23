import { describe, expect, test } from "bun:test";
import { RedisEventBus } from "#src/index.ts";
import { focusEnded, until } from "./event-bus-contract.ts";
import { TEST_REDIS_URL, useTestRedis } from "./redis-support.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Behaviour that only exists on Redis Streams (the shared EventBus contract runs in adapters.test.ts). Needs TEST_REDIS_URL.
if (TEST_REDIS_URL) {
  const { redis, namespace } = useTestRedis((ns) => [`${ns}:*`]);
  let streams = 0;
  const newBus = (options: { retryDelayMs?: number; blockMs?: number } = {}) => {
    const stream = `${namespace}:bus:${++streams}`;
    return { stream, bus: new RedisEventBus(redis, { stream, retryDelayMs: 100, blockMs: 50, ...options }) };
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
      const { bus } = newBus({ retryDelayMs: 150 });
      const times: number[] = [];
      const h = await bus.subscribe({ group: "worker", consumer: "worker-1" }, async () => {
        times.push(Date.now());
        if (times.length === 1) {
          await wait(200); // slower than retryDelayMs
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
  });
}
