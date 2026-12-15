import { describe, expect, test } from "bun:test";
import { FakeClock, MemoryEventBus } from "@xom/adapters";
import type { EventBus } from "@xom/core/ports/event-bus";
import { Id } from "@xom/protocol";
import { BusEvent } from "@xom/protocol/bus";
import { createRecordingBusPublisher, recordingBusEventId } from "#src/recording-bus.ts";

const quiet = { info() {}, warn() {}, error() {} };
const retry = () => ({ clock: new FakeClock(), retrySleep: async () => {}, random: () => 0.5 });

describe("recordingBusEventId", () => {
  test("is a stable UUIDv7, different per type and per recording, and never the recording id", () => {
    const recordingId = Bun.randomUUIDv7();
    const started = recordingBusEventId("recording.started", recordingId);
    const stopped = recordingBusEventId("recording.stopped", recordingId);
    expect(Id.safeParse(started).success).toBe(true);
    expect(Id.safeParse(stopped).success).toBe(true);
    expect(recordingBusEventId("recording.started", recordingId)).toBe(started);
    expect(started).not.toBe(stopped);
    expect(started).not.toBe(recordingId);
    expect(stopped).not.toBe(recordingId);
    expect(recordingBusEventId("recording.started", Bun.randomUUIDv7())).not.toBe(started);
  });
});

describe("recording bus publisher", () => {
  const ids = () => ({
    spaceId: Bun.randomUUIDv7(),
    recordingId: Bun.randomUUIDv7(),
    zoneId: Bun.randomUUIDv7(),
    spaceItemId: Bun.randomUUIDv7(),
    userId: Bun.randomUUIDv7(),
  });

  test("publishes valid recording.started and recording.stopped events", async () => {
    const bus = new MemoryEventBus();
    const delivered: BusEvent[] = [];
    await bus.subscribe({ group: "test", consumer: "a" }, async (event) => {
      delivered.push(event);
    });
    const publisher = createRecordingBusPublisher(bus, quiet, retry());
    const i = ids();
    await publisher.started({
      spaceId: i.spaceId,
      recordingId: i.recordingId,
      zoneId: i.zoneId,
      spaceItemId: i.spaceItemId,
      startedBy: i.userId,
      t: 1_700_000_000_000,
    });
    await publisher.stopped({
      spaceId: i.spaceId,
      recordingId: i.recordingId,
      zoneId: i.zoneId,
      reason: "limit_reached",
      byUserId: null,
      t: 1_700_000_100_000,
    });
    await Bun.sleep(50);
    expect(delivered.map((e) => BusEvent.parse(e))).toEqual([
      {
        busEventId: recordingBusEventId("recording.started", i.recordingId),
        type: "recording.started",
        v: 1,
        t: 1_700_000_000_000,
        spaceId: i.spaceId,
        data: {
          recordingId: i.recordingId,
          zoneId: i.zoneId,
          spaceItemId: i.spaceItemId,
          startedBy: i.userId,
        },
      },
      {
        busEventId: recordingBusEventId("recording.stopped", i.recordingId),
        type: "recording.stopped",
        v: 1,
        t: 1_700_000_100_000,
        spaceId: i.spaceId,
        data: { recordingId: i.recordingId, zoneId: i.zoneId, reason: "limit_reached", byUserId: null },
      },
    ]);
  });

  test("a retry after a lost response delivers once under the same busEventId", async () => {
    const memory = new MemoryEventBus();
    const delivered: BusEvent[] = [];
    await memory.subscribe({ group: "test", consumer: "a" }, async (event) => {
      delivered.push(event);
    });
    const attempted: BusEvent[] = [];
    const bus: EventBus = {
      publish: async (event, options) => {
        attempted.push(event);
        await memory.publish(event, options);
        if (attempted.length === 1) throw new Error("publish response lost");
      },
      subscribe: (sub, handler) => memory.subscribe(sub, handler),
    };
    const i = ids();
    const ok = await createRecordingBusPublisher(bus, quiet, retry()).stopped({
      spaceId: i.spaceId,
      recordingId: i.recordingId,
      zoneId: i.zoneId,
      reason: "stopped",
      byUserId: i.userId,
      t: 1,
    });
    await Bun.sleep(50);
    expect(ok).toBe(true);
    expect(attempted).toHaveLength(2);
    expect(new Set(attempted.map((e) => e.busEventId)).size).toBe(1);
    expect(delivered).toHaveLength(1);
  });

  test("without a bus nothing is published and the call succeeds", async () => {
    const i = ids();
    const ok = await createRecordingBusPublisher(undefined, quiet, retry()).started({
      spaceId: i.spaceId,
      recordingId: i.recordingId,
      zoneId: i.zoneId,
      spaceItemId: i.spaceItemId,
      startedBy: i.userId,
      t: 1,
    });
    expect(ok).toBe(true);
  });
});
