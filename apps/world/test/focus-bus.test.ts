import { describe, expect, test } from "bun:test";
import { FakeClock, MemoryEventBus } from "@xom/adapters";
import type { EventBus } from "@xom/core/ports/event-bus";
import type { BusEvent } from "@xom/protocol/bus";
import type { QueuedFact } from "@xom/services";
import { emitFocusBusEvents } from "#src/focus-bus.ts";

function focusEndedFact(): QueuedFact & { fact: Extract<QueuedFact["fact"], { kind: "focus_ended" }> } {
  const startedAt = 1_700_000_000_000;
  return {
    spaceId: Bun.randomUUIDv7(),
    fact: {
      kind: "focus_ended",
      focusSessionId: Bun.randomUUIDv7(),
      userId: Bun.randomUUIDv7(),
      rhythm: "free",
      startedAt,
      endedAt: startedAt + 30 * 60_000,
      focusedSeconds: 30 * 60,
      focusedMinutes: 30,
      reason: "stopped",
    },
  };
}

function focusStartedFact(): QueuedFact {
  return {
    spaceId: Bun.randomUUIDv7(),
    fact: {
      kind: "focus_started",
      focusSessionId: Bun.randomUUIDv7(),
      userId: Bun.randomUUIDv7(),
      rhythm: "free",
      rhythmAnchorAt: 1_700_000_000_000,
      zoneId: null,
      startedAt: 1_700_000_000_000,
    },
  };
}

describe("focus bus publisher", () => {
  test("retries a failed focus.started publish with the same busEventId", async () => {
    const attempted: BusEvent[] = [];
    const delays: number[] = [];
    const errors: string[] = [];
    const clock = new FakeClock();
    const bus: EventBus = {
      publish: async (event) => {
        attempted.push(event);
        if (attempted.length < 3) throw new Error("event bus unavailable");
      },
      subscribe: async () => ({ stop: async () => {} }),
    };

    await emitFocusBusEvents(
      bus,
      () => Bun.randomUUIDv7(),
      { info() {}, warn() {}, error: (message) => errors.push(message) },
      [focusStartedFact()],
      {
        clock,
        retrySleep: async (ms) => {
          delays.push(ms);
          clock.advance(ms);
        },
        random: () => 0.5,
      },
      async () => {},
    );

    expect(attempted.map((event) => event.type)).toEqual(["focus.started", "focus.started", "focus.started"]);
    expect(new Set(attempted.map((event) => event.busEventId)).size).toBe(1);
    expect(delays).toEqual([50, 100]);
    expect(errors).toEqual([]);
  });

  test("logs a focus.started failure only after all attempts", async () => {
    const attempted: BusEvent[] = [];
    const errors: string[] = [];
    const clock = new FakeClock();
    const bus: EventBus = {
      publish: async (event) => {
        attempted.push(event);
        throw new Error("event bus unavailable");
      },
      subscribe: async () => ({ stop: async () => {} }),
    };

    await emitFocusBusEvents(
      bus,
      () => Bun.randomUUIDv7(),
      { info() {}, warn() {}, error: (message) => errors.push(message) },
      [focusStartedFact()],
      { clock, retrySleep: async () => {}, random: () => 0.5 },
      async () => {},
    );

    expect(attempted).toHaveLength(3);
    expect(errors).toEqual([expect.stringContaining("failed to emit focus.started after 3 attempts")]);
  });

  test("retries a failed publish with the same busEventId and delivers once", async () => {
    const eventBus = new MemoryEventBus();
    const delivered: BusEvent[] = [];
    const subscription = await eventBus.subscribe(
      { group: "focus-bus-test", consumer: "worker", types: ["focus.ended"] },
      async (event) => {
        delivered.push(event);
      },
    );
    const attempted: BusEvent[] = [];
    const delays: number[] = [];
    const errors: string[] = [];
    const marked: string[] = [];
    const clock = new FakeClock();
    let attempts = 0;
    const bus: EventBus = {
      publish: async (event, options) => {
        attempts++;
        attempted.push(event);
        await eventBus.publish(event, options);
        if (attempts === 1) throw new Error("publish response lost");
      },
      subscribe: (subscriptionInput, handler) => eventBus.subscribe(subscriptionInput, handler),
    };

    const ended = focusEndedFact();
    await emitFocusBusEvents(
      bus,
      () => Bun.randomUUIDv7(),
      { info() {}, warn() {}, error: (message) => errors.push(message) },
      [ended],
      {
        clock,
        retrySleep: async (ms) => {
          delays.push(ms);
          clock.advance(ms);
        },
        random: () => 0.5,
      },
      async (focusSessionId) => {
        marked.push(focusSessionId);
      },
    );
    await subscription.stop();

    expect(attempts).toBe(2);
    expect(attempted).toHaveLength(2);
    expect(attempted[0]?.busEventId).toBe(attempted[1]?.busEventId);
    expect(delivered).toHaveLength(1);
    expect(delivered[0]?.type).toBe("focus.ended");
    expect(delivered[0]?.busEventId).toBe(ended.fact.focusSessionId);
    expect(marked).toEqual([ended.fact.focusSessionId]);
    expect(delays).toEqual([50]);
    expect(errors).toEqual([]);
  });

  test("logs only after all publish attempts fail", async () => {
    const attempted: BusEvent[] = [];
    const delays: number[] = [];
    const errors: string[] = [];
    const marked: string[] = [];
    const clock = new FakeClock();
    const bus: EventBus = {
      publish: async (event) => {
        attempted.push(event);
        throw new Error("event bus unavailable");
      },
      subscribe: async () => ({ stop: async () => {} }),
    };

    const ended = focusEndedFact();
    await emitFocusBusEvents(
      bus,
      () => Bun.randomUUIDv7(),
      { info() {}, warn() {}, error: (message) => errors.push(message) },
      [ended],
      {
        clock,
        retrySleep: async (ms) => {
          delays.push(ms);
          clock.advance(ms);
        },
        random: () => 0.5,
      },
      async (focusSessionId) => {
        marked.push(focusSessionId);
      },
    );

    expect(attempted).toHaveLength(3);
    expect(new Set(attempted.map((event) => event.busEventId)).size).toBe(1);
    expect(delays).toEqual([50, 100]);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("after 3 attempts");
    expect(marked).toEqual([]);
  });
});
