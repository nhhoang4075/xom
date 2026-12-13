import { describe, expect, test } from "bun:test";

import {
  FakeNotifier,
  MemoryEventBus,
  MemoryPresenceStore,
  MemoryRewardCapStore,
  randomIds,
} from "@xom/adapters";

import type { BusEvent } from "@xom/protocol/bus";
import { defineConsumer, registerConsumers, startConsumers, type WorkerDeps } from "#src/consumer.ts";

const quiet = { info() {}, warn() {}, error() {} };
const deps = {
  db: {} as never,
  clock: { now: () => new Date() },
  ids: randomIds,
  eventBus: new MemoryEventBus(),
  capStore: new MemoryRewardCapStore(),
  notifier: new FakeNotifier(),
  presenceStore: new MemoryPresenceStore(),
  logger: quiet,
} satisfies WorkerDeps;

const focusEnded = (): BusEvent => ({
  busEventId: Bun.randomUUIDv7(),
  type: "focus.ended",
  v: 1,
  t: 1_760_000_000_000,
  spaceId: null,
  data: {
    focusSessionId: Bun.randomUUIDv7(),
    userId: Bun.randomUUIDv7(),
    rhythm: "free",
    startedAt: 1_760_000_000_000,
    endedAt: 1_760_001_800_000,
    focusedMinutes: 30,
    reason: "stopped",
  },
});
const zoneEntered = (): BusEvent => ({
  busEventId: Bun.randomUUIDv7(),
  type: "zone.entered",
  v: 1,
  t: 1_760_000_000_000,
  spaceId: null,
  data: {
    zoneVisitId: Bun.randomUUIDv7(),
    zoneId: Bun.randomUUIDv7(),
    userId: Bun.randomUUIDv7(),
    via: "walk",
  },
});
const until = async (cond: () => boolean) => {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > 2000) throw new Error("timeout");
    await new Promise((r) => setTimeout(r, 2));
  }
};

describe("consumer registry", () => {
  test("rejects duplicate names and empty types", () => {
    const a = defineConsumer({ name: "a", types: ["focus.ended"], handle: async () => {} });
    expect(() => registerConsumers([a, a])).toThrow('Duplicate consumer name "a"');
    expect(() => registerConsumers([{ name: "b", types: [], handle: async () => {} }])).toThrow(
      "no event types",
    );
    expect(
      registerConsumers([
        a,
        defineConsumer({ name: "c", types: ["focus.ended", "zone.entered"], handle: async () => {} }),
      ]).types,
    ).toEqual(["focus.ended", "zone.entered"]);
  });
});

describe("startConsumers on MemoryEventBus", () => {
  test("routes each event only to consumers of its type, in group `worker`", async () => {
    const bus = new MemoryEventBus({ retryDelayMs: 10 });
    const focus: string[] = [];
    const zone: string[] = [];
    const registry = registerConsumers([
      defineConsumer({
        name: "f",
        types: ["focus.ended"],
        handle: async (e) => void focus.push(e.data.focusSessionId),
      }),
      defineConsumer({
        name: "z",
        types: ["zone.entered"],
        handle: async (e) => void zone.push(e.data.zoneId),
      }),
    ]);
    const h = await startConsumers(bus, registry, deps, "worker-1");
    const e = focusEnded();
    await bus.publish(e);
    await bus.publish(zoneEntered());
    await until(() => focus.length === 1 && zone.length === 1);
    expect(focus).toEqual([e.type === "focus.ended" ? e.data.focusSessionId : ""]);
    await h.stop();
  });

  test("a failing consumer gets the event again; the other consumer still runs", async () => {
    const bus = new MemoryEventBus({ retryDelayMs: 10 });
    let fails = 0;
    const ok: string[] = [];
    const registry = registerConsumers([
      defineConsumer({
        name: "flaky",
        types: ["focus.ended"],
        handle: async () => {
          if (++fails < 2) throw new Error("boom");
        },
      }),
      defineConsumer({ name: "ok", types: ["focus.ended"], handle: async (e) => void ok.push(e.busEventId) }),
    ]);
    const h = await startConsumers(bus, registry, deps, "worker-1");
    await bus.publish(focusEnded());
    await until(() => fails >= 2 && ok.length >= 2);
    await h.stop();
    expect(ok.length).toBe(2);
  });

  test("an empty registry does not subscribe (an empty types list would mean every type)", async () => {
    const bus = new MemoryEventBus();
    const h = await startConsumers(bus, registerConsumers([]), deps, "worker-1");
    await h.stop();
  });
});
