import { describe, expect, test } from "bun:test";
import type { EventBus } from "@xom/core/ports/event-bus";
import type { BusEvent } from "@xom/protocol/bus";

export function focusEnded(busEventId: string = Bun.randomUUIDv7()): BusEvent {
  return {
    busEventId,
    type: "focus.ended",
    v: 1,
    t: 1_760_000_000_000,
    spaceId: Bun.randomUUIDv7(),
    data: {
      focusSessionId: Bun.randomUUIDv7(),
      userId: Bun.randomUUIDv7(),
      rhythm: "free",
      startedAt: 1_760_000_000_000,
      endedAt: 1_760_001_800_000,
      focusedMinutes: 30,
      reason: "stopped",
    },
  };
}

export function zoneEntered(busEventId: string = Bun.randomUUIDv7()): BusEvent {
  return {
    busEventId,
    type: "zone.entered",
    v: 1,
    t: 1_760_000_000_000,
    spaceId: Bun.randomUUIDv7(),
    data: {
      zoneVisitId: Bun.randomUUIDv7(),
      zoneId: Bun.randomUUIDv7(),
      userId: Bun.randomUUIDv7(),
      via: "walk",
    },
  };
}

export async function until(
  cond: () => boolean | Promise<boolean>,
  what: string,
  timeoutMs = 2000,
): Promise<void> {
  const start = Date.now();
  while (!(await cond())) {
    if (Date.now() - start > timeoutMs) throw new Error(`timed out waiting for: ${what}`);
    await new Promise((r) => setTimeout(r, 2));
  }
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type DeadLetterProbe = {
  deadLetters(bus: EventBus): Promise<{ type: string; payload: string; deliveries: number; group: string }[]>;
  injectCorrupt(bus: EventBus): Promise<void>;
};

export function testEventBusContract(name: string, makeBus: () => EventBus, dead?: DeadLetterProbe) {
  describe(`EventBus contract: ${name}`, () => {
    test("publish then a subscribed consumer receives the same event", async () => {
      const bus = makeBus();
      const got: BusEvent[] = [];
      const h = await bus.subscribe({ group: "worker", consumer: "worker-1" }, async (e) => void got.push(e));
      const event = focusEnded();
      await bus.publish(event);
      await until(() => got.length === 1, "event delivered");
      expect(got[0]).toEqual(event);
      await h.stop();
    });

    test("concurrent idempotent publishes append the bus event once", async () => {
      const bus = makeBus();
      const got: string[] = [];
      const event = focusEnded();
      const sentinel = zoneEntered();

      await Promise.all([
        bus.publish(event, { deduplicate: true }),
        bus.publish(event, { deduplicate: true }),
      ]);
      await bus.publish(sentinel, { deduplicate: true });
      const h = await bus.subscribe(
        { group: "worker", consumer: "worker-1" },
        async (e) => void got.push(e.busEventId),
      );
      try {
        await until(() => got.includes(sentinel.busEventId), "sentinel delivered");
        expect(got).toEqual([event.busEventId, sentinel.busEventId]);
      } finally {
        await h.stop();
      }
    });

    test("deduplicates retry envelopes with a stable caller key", async () => {
      const bus = makeBus();
      const got: string[] = [];
      const first = focusEnded();
      const retry = { ...first, busEventId: Bun.randomUUIDv7(), t: first.t + 1 };
      const deduplicationKey = `focus-confirm:${Bun.randomUUIDv7()}:${Bun.randomUUIDv7()}`;

      await bus.publish(first, { deduplicate: true, deduplicationKey });
      await bus.publish(retry, { deduplicate: true, deduplicationKey });
      const h = await bus.subscribe(
        { group: "worker", consumer: "worker-1" },
        async (event) => void got.push(event.busEventId),
      );
      try {
        await until(() => got.length === 1, "one stable-key event delivered");
        expect(got).toEqual([first.busEventId]);
      } finally {
        await h.stop();
      }
    });

    test("two groups (worker, world) each receive every event", async () => {
      const bus = makeBus();
      const worker: string[] = [];
      const world: string[] = [];
      const a = await bus.subscribe(
        { group: "worker", consumer: "worker-1" },
        async (e) => void worker.push(e.busEventId),
      );
      const b = await bus.subscribe(
        { group: "world", consumer: "world-1" },
        async (e) => void world.push(e.busEventId),
      );
      const e1 = focusEnded();
      const e2 = zoneEntered();
      await bus.publish(e1);
      await bus.publish(e2);
      await until(() => worker.length === 2 && world.length === 2, "both groups got both events");
      expect(worker.sort()).toEqual([e1.busEventId, e2.busEventId].sort());
      expect(world.sort()).toEqual([e1.busEventId, e2.busEventId].sort());
      await a.stop();
      await b.stop();
    });

    test("two consumers in the same group share events: each event goes to exactly one of them", async () => {
      const bus = makeBus();
      const one: string[] = [];
      const two: string[] = [];
      const a = await bus.subscribe({ group: "worker", consumer: "worker-1" }, async (e) => {
        await pause(20);
        one.push(e.busEventId);
      });
      const b = await bus.subscribe({ group: "worker", consumer: "worker-2" }, async (e) => {
        await pause(20);
        two.push(e.busEventId);
      });
      const events = Array.from({ length: 6 }, () => focusEnded());
      for (const e of events) await bus.publish(e);
      await until(() => one.length + two.length >= 6, "all events handled");
      await pause(60);
      const all = [...one, ...two];
      expect(all.length).toBe(6);
      expect(new Set(all)).toEqual(new Set(events.map((e) => e.busEventId)));
      expect(one.length).toBeGreaterThan(0);
      expect(two.length).toBeGreaterThan(0);
      await a.stop();
      await b.stop();
    });

    test("types filters events; filtered events are acked and never redelivered", async () => {
      const bus = makeBus();
      const got: string[] = [];
      const h = await bus.subscribe(
        { group: "worker", consumer: "worker-1", types: ["focus.ended"] },
        async (e) => {
          got.push(e.type);
        },
      );
      await bus.publish(zoneEntered());
      await bus.publish(focusEnded());
      await bus.publish(zoneEntered());
      await until(() => got.length === 1, "focus.ended delivered");
      await pause(80);
      expect(got).toEqual(["focus.ended"]);
      await h.stop();
      const later: string[] = [];
      const h2 = await bus.subscribe(
        { group: "worker", consumer: "worker-2" },
        async (e) => void later.push(e.type),
      );
      await pause(80);
      expect(later).toEqual([]);
      await h2.stop();
    });

    test("a handler that throws gets the event again after the retry delay; a handler that succeeds is not called again", async () => {
      const bus = makeBus();
      const calls: number[] = [];
      let n = 0;
      const h = await bus.subscribe({ group: "worker", consumer: "worker-1" }, async () => {
        calls.push(++n);
        if (n < 3) throw new Error("boom");
      });
      await bus.publish(focusEnded());
      await until(() => calls.length === 3, "redelivered twice then handled");
      await pause(120);
      expect(calls).toEqual([1, 2, 3]);
      await h.stop();
    });

    if (dead) {
      const untilDead = async (bus: EventBus, n: number) => {
        const start = Date.now();
        while ((await dead.deadLetters(bus)).length < n) {
          if (Date.now() - start > 5000) throw new Error("timed out waiting for the dead letter");
          await pause(10);
        }
      };

      test("a handler that always throws gets exactly 5 deliveries, then the event is dead-lettered and not delivered again", async () => {
        const bus = makeBus();
        let calls = 0;
        const h = await bus.subscribe({ group: "worker", consumer: "worker-1" }, async () => {
          calls++;
          throw new Error("boom");
        });
        const event = focusEnded();
        await bus.publish(event);
        await untilDead(bus, 1);
        await pause(300);
        expect(calls).toBe(5);
        const letters = await dead.deadLetters(bus);
        expect(letters.length).toBe(1);
        expect(letters[0]?.deliveries).toBe(5);
        expect(letters[0]?.group).toBe("worker");
        expect(letters[0]?.type).toBe("focus.ended");
        expect(JSON.parse(letters[0]?.payload ?? "{}").busEventId).toBe(event.busEventId);
        await h.stop();
      });

      test("a handler that fails twice and then succeeds is not dead-lettered", async () => {
        const bus = makeBus();
        let calls = 0;
        let done = 0;
        const h = await bus.subscribe({ group: "worker", consumer: "worker-1" }, async () => {
          if (++calls <= 2) throw new Error("boom");
          done++;
        });
        await bus.publish(focusEnded());
        await until(() => done === 1, "third delivery handled", 3000);
        await pause(300);
        expect(calls).toBe(3);
        expect(await dead.deadLetters(bus)).toEqual([]);
        await h.stop();
      });

      test("a corrupt payload is never handled and goes through the same 5 deliveries to the dead letters", async () => {
        const bus = makeBus();
        let calls = 0;
        await dead.injectCorrupt(bus);
        const h = await bus.subscribe({ group: "worker", consumer: "worker-1" }, async () => void calls++);
        await untilDead(bus, 1);
        const letters = await dead.deadLetters(bus);
        expect(calls).toBe(0);
        expect(letters[0]?.deliveries).toBe(5);
        expect(letters[0]?.payload).toBe("{not json");
        await h.stop();
      });
    }

    test("publish rejects an event that fails the BusEvent schema and delivers nothing", async () => {
      const bus = makeBus();
      const got: BusEvent[] = [];
      const h = await bus.subscribe({ group: "worker", consumer: "worker-1" }, async (e) => void got.push(e));
      const bad = { ...focusEnded(), busEventId: "not-a-uuidv7" } as BusEvent;
      await expect(bus.publish(bad)).rejects.toThrow();
      const wrongData = { ...focusEnded(), data: { focusSessionId: "x" } } as unknown as BusEvent;
      await expect(bus.publish(wrongData)).rejects.toThrow();
      await pause(60);
      expect(got).toEqual([]);
      await h.stop();
    });

    test("stop() waits for the event being handled, then no more events arrive", async () => {
      const bus = makeBus();
      let finished = false;
      let started = false;
      const got: string[] = [];
      const h = await bus.subscribe({ group: "worker", consumer: "worker-1" }, async (e) => {
        got.push(e.busEventId);
        started = true;
        await pause(60);
        finished = true;
      });
      await bus.publish(focusEnded());
      await until(() => started, "handler started");
      await h.stop();
      expect(finished).toBe(true);
      await bus.publish(focusEnded());
      await pause(60);
      expect(got.length).toBe(1);
      await h.stop();
    });
  });
}
