import { describe, expect, test } from "bun:test";
import type { EventBus } from "@xom/core/ports/event-bus";
import type { BusEvent } from "@xom/protocol/bus";

/** Một `focus.ended` hợp lệ theo envelope của spec/04 §13: `{busEventId (UUIDv7), type, v: 1, t, spaceId | null, data}`. */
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

/** Một `zone.entered` hợp lệ, dùng làm event khác `type` để thử bộ lọc `types`. */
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

export async function until(cond: () => boolean, what: string, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > timeoutMs) throw new Error(`timed out waiting for: ${what}`);
    await new Promise((r) => setTimeout(r, 2));
  }
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Bộ contract test tái sử dụng cho port {@link EventBus} (spec/03 §4: mỗi port có một bộ contract test chạy cho mọi adapter).
 * Ngữ nghĩa theo spec/04 §13 (consumer group `worker`, `world`; event theo envelope BusEvent) và đề bài issue #104:
 * mỗi group nhận mọi event, consumer cùng group chia nhau, ack sau khi handler resolve, lỗi thì giao lại, `types` lọc
 * (event bị lọc vẫn ack), event sai schema bị từ chối, `stop()` chờ event đang xử lý.
 *
 * `makeBus` phải trả về bus mới, sạch, có `retryDelayMs` nhỏ (≤ 100 ms) để test không chờ lâu.
 */
export type DeadLetterProbe = {
  /** Event đã vào danh sách lỗi của bus này (bản Redis: stream `<stream>:dead`, bản bộ nhớ: `deadLetters()`). */
  deadLetters(bus: EventBus): Promise<{ type: string; payload: string; deliveries: number; group: string }[]>;
  /** Nhét thẳng một entry hỏng (payload không parse được) vào hàng của bus, bỏ qua `publish`. */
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
      // Slow handlers so both consumers are busy at the same time and the group must hand out different events.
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
      await pause(60); // no late duplicates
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
      // The group did not get stuck on filtered events: a later consumer in the same group sees nothing pending.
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
      expect(calls).toEqual([1, 2, 3]); // acked after the third call, so no fourth
      await h.stop();
    });

    // Decision 24/10/2026: at most 5 deliveries in total, then dead-letter (values come from the decision, not from the code).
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
        await dead.injectCorrupt(bus); // before subscribing: a new group sees what the stream already holds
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
      await h.stop(); // safe to call twice
    });
  });
}
