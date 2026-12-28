import { expect, jest, test } from "bun:test";
import { BUS_RETENTION_MS } from "@xom/core/ports/event-bus";
import type { BusEvent } from "@xom/protocol/bus";
import { encodeServerMessage } from "@xom/protocol/codec";
import { Conn } from "#src/connection.ts";
import { createQuestProgressSync } from "#src/quest-progress-sync.ts";

test("a burst uses one deadline, rechecks recipients, expires deduplication and cancels on shutdown", () => {
  jest.useFakeTimers();
  try {
    const spaceId = Bun.randomUUIDv7();
    const questId = Bun.randomUUIDv7();
    const first = new Conn(Bun.randomUUIDv7(), spaceId, "member", Date.now());
    const second = new Conn(Bun.randomUUIDv7(), spaceId, "member", Date.now());
    first.state = "joined";
    const conns = new Map([
      [first.userId, first],
      [second.userId, second],
    ]);
    const recipients: string[] = [];
    const sync = createQuestProgressSync({
      connections: () => conns,
      now: Date.now,
      encode: encodeServerMessage,
      sendBytes: (conn) => recipients.push(conn.userId),
    });
    const progress = (coins: number): Extract<BusEvent, { type: "quest.progressed" }> => ({
      type: "quest.progressed",
      v: 1,
      t: Date.now(),
      busEventId: Bun.randomUUIDv7(),
      spaceId,
      data: { scope: "space", questId, progress: { coins }, target: { coins: 1500 }, completed: false },
    });

    sync.handle(progress(1));
    jest.advanceTimersByTime(1000);
    for (let coins = 2; coins <= 100; coins++) sync.handle(progress(coins));
    first.closing = true;
    second.state = "joined";
    jest.advanceTimersByTime(3999);
    const latest = progress(101);
    sync.handle(latest);
    expect(jest.getTimerCount()).toBe(1);
    expect(recipients).toEqual([first.userId]);
    jest.advanceTimersByTime(1);
    expect(recipients).toEqual([first.userId, second.userId]);
    jest.advanceTimersByTime(5000);
    sync.handle(latest);
    expect(recipients).toHaveLength(2);
    jest.advanceTimersByTime(BUS_RETENTION_MS);
    sync.tick(Date.now());
    sync.handle(latest);
    expect(recipients).toHaveLength(3);
    sync.handle(progress(102));
    expect(jest.getTimerCount()).toBe(1);
    sync.stop();
    expect(jest.getTimerCount()).toBe(0);
    jest.advanceTimersByTime(5000);
    expect(recipients).toHaveLength(3);
  } finally {
    jest.useRealTimers();
  }
});
