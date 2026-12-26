import { describe, expect, test } from "bun:test";
import { RedisEventBus } from "#src/event-bus/redis.ts";
import type { SharedRedis } from "#src/redis/client.ts";
import { focusEnded } from "./event-bus-contract.ts";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (condition: () => boolean, reason: string, timeoutMs = 1000) => {
  const started = Date.now();
  while (!condition()) {
    if (Date.now() - started > timeoutMs) throw new Error(`timed out waiting for ${reason}`);
    await wait(5);
  }
};

class FakeReader {
  private blocked: { reject: (error: Error) => void } | undefined;

  constructor(private readonly redis: FakeRedis) {}

  disconnect() {
    this.blocked?.reject(new Error("reader disconnected"));
    this.blocked = undefined;
  }

  xreadgroup(...args: unknown[]) {
    return this.redis.read(this, args);
  }

  block(reject: (error: Error) => void) {
    this.blocked = { reject };
  }
}

class FakeRedis {
  readonly readCalls: unknown[][] = [];
  autoClaims = 0;
  summaryReads = 0;
  acks = 0;
  deadLetters = 0;
  pending = false;
  deliveries = 0;
  retryAt = Number.POSITIVE_INFINITY;
  firstRead = true;

  constructor(private readonly retryCapMs: number) {}

  duplicate() {
    return new FakeReader(this);
  }

  async xgroup() {
    return "OK";
  }

  async xautoclaim(..._args: unknown[]) {
    this.autoClaims++;
    if (!this.pending || Date.now() < this.retryAt) return ["0-0", []];
    this.deliveries++;
    this.retryAt = Number.POSITIVE_INFINITY;
    return ["0-0", [["1-0", ["type", "focus.ended", "payload", JSON.stringify(focusEnded())]]]];
  }

  async xpending(...args: unknown[]) {
    if (args.length === 2) {
      this.summaryReads++;
      return [this.pending ? 1 : 0, this.pending ? "1-0" : null, this.pending ? "1-0" : null, []];
    }
    return this.pending ? [["1-0", "worker-1", 0, this.deliveries]] : [];
  }

  async xclaim(...args: unknown[]) {
    const idle = Number(args[6] ?? this.retryCapMs);
    this.retryAt = Date.now() + this.retryCapMs - idle;
    return ["1-0"];
  }

  async xack() {
    this.acks++;
    this.pending = false;
    return 1;
  }

  multi() {
    const chain = {
      xadd: (..._args: unknown[]) => {
        this.deadLetters++;
        return chain;
      },
      xack: (..._args: unknown[]) => chain,
      exec: async () => {
        this.pending = false;
        this.acks++;
        return [
          [null, "2-0"],
          [null, 1],
        ];
      },
    };
    return chain;
  }

  read(reader: FakeReader, args: unknown[]) {
    this.readCalls.push(args);
    if (this.firstRead) {
      this.firstRead = false;
      this.pending = true;
      this.deliveries = 1;
      return Promise.resolve([
        ["bus", [["1-0", ["type", "focus.ended", "payload", JSON.stringify(focusEnded())]]]],
      ]);
    }
    return new Promise((_resolve, reject) => {
      reader.block((error) => reject(error));
    });
  }
}

function createBus(
  redis: FakeRedis,
  options: { retryCapMs?: number; retryBaseMs?: number; maxDeliveries?: number } = {},
) {
  return new RedisEventBus({ client: redis } as unknown as SharedRedis, {
    sleepWhenIdle: true,
    blockMs: 15,
    retryBaseMs: options.retryBaseMs ?? 5,
    retryCapMs: options.retryCapMs ?? 40,
    maxDeliveries: options.maxDeliveries,
    random: () => 1,
    onDeadLetter: () => {},
  });
}

describe("RedisEventBus sleepWhenIdle", () => {
  test("keeps an idle reader blocked without repeat commands and stops promptly", async () => {
    const redis = new FakeRedis(40);
    redis.firstRead = false;
    const bus = createBus(redis);
    const handle = await bus.subscribe({ group: "world", consumer: "world-1" }, async () => {});
    await until(() => redis.readCalls.length === 1, "blocking read");
    await wait(40);

    expect(redis.autoClaims).toBe(1);
    expect(redis.summaryReads).toBe(1);
    const blockIndex = redis.readCalls[0]?.indexOf("BLOCK") ?? -1;
    expect(redis.readCalls[0]?.[blockIndex]).toBe("BLOCK");
    expect(redis.readCalls[0]?.[blockIndex + 1]).toBe(0);
    const started = Date.now();
    await handle.stop();
    expect(Date.now() - started).toBeLessThan(100);
    await bus.close();
  });

  test("reclaims failed entries after their retry delay while the reader blocks forever", async () => {
    const redis = new FakeRedis(40);
    const bus = createBus(redis);
    let calls = 0;
    const handle = await bus.subscribe({ group: "world", consumer: "world-1" }, async () => {
      calls++;
      if (calls === 1) throw new Error("temporary failure");
    });
    await until(() => calls === 2, "retry delivery");

    expect(redis.readCalls.every((args) => args[args.indexOf("BLOCK") + 1] === 0)).toBe(true);
    expect(redis.acks).toBe(1);
    expect(redis.pending).toBe(false);
    await handle.stop();
    await bus.close();
  });

  test("dead-letters the configured final failed delivery", async () => {
    const redis = new FakeRedis(40);
    const bus = createBus(redis, { maxDeliveries: 1 });
    const handle = await bus.subscribe({ group: "world", consumer: "world-1" }, async () => {
      throw new Error("permanent failure");
    });
    await until(() => redis.deadLetters === 1, "dead letter");

    expect(redis.acks).toBe(1);
    expect(redis.pending).toBe(false);
    expect(redis.readCalls[0]?.[redis.readCalls[0]?.indexOf("BLOCK") + 1]).toBe(0);
    await handle.stop();
    await bus.close();
  });
});
