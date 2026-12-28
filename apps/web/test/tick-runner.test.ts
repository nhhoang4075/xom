import { describe, expect, test } from "bun:test";
import { ClockSync, LeadController, type MoveCommand, TICK_MS } from "@xom/core/sim";
import type { Intent } from "#src/lib/world/input.ts";
import { type SentMove, TickRunner } from "#src/lib/world/tick-runner.ts";

const SERVER_TICK_AT_CLIENT_ZERO = 100;
const STILL: Intent = { dx: 0, dy: 0 };
const RIGHT: Intent = { dx: 1, dy: 0 };
const DOWN: Intent = { dx: 0, dy: 1 };

function measuredClock(): ClockSync {
  const clock = new ClockSync();
  clock.recordPong(
    { clientT: 0, t: SERVER_TICK_AT_CLIENT_ZERO * TICK_MS, tick: SERVER_TICK_AT_CLIENT_ZERO },
    0,
  );
  return clock;
}

function harness(clock: ClockSync = measuredClock()) {
  const state = {
    intent: STILL,
    sent: [] as SentMove[],
    sentAt: [] as number[],
    recorded: [] as { tick: number; input: MoveCommand | null }[],
    now: 0,
    socketOpen: true,
  };
  const runner = new TickRunner({
    clock,
    lead: new LeadController(),
    intent: () => state.intent,
    send: (move) => {
      if (!state.socketOpen) return false;
      state.sent.push(move);
      state.sentAt.push(state.now);
      return true;
    },
    record: (tick, input) => state.recorded.push({ tick, input }),
  });
  const runFor = (ms: number, stepMs = 10) => {
    const end = state.now + ms;
    while (state.now < end) {
      state.now += stepMs;
      runner.run(state.now);
    }
  };
  return { state, runner, runFor };
}

describe("tick runner", () => {
  test("nothing is sent or recorded before the first clock offset exists", () => {
    const h = harness(new ClockSync());
    h.state.intent = RIGHT;
    h.runFor(1000);
    expect(h.state.sent).toEqual([]);
    expect(h.state.recorded).toEqual([]);
  });

  test("moving sends one message per tick with strictly increasing ticks", () => {
    const h = harness();
    h.state.intent = RIGHT;
    h.runFor(1000);
    const ticks = h.state.sent.map((m) => m.tick);
    expect(ticks.length).toBeGreaterThanOrEqual(14);
    expect(ticks.length).toBeLessThanOrEqual(16);
    for (let i = 1; i < ticks.length; i++) expect(ticks[i]).toBe((ticks[i - 1] ?? 0) + 1);
    expect(h.state.sent.every((m) => m.dx === 1 && m.dy === 0)).toBe(true);
  });

  test("the first tick sent is the tick the client should run now (lead 3)", () => {
    const h = harness();
    h.state.intent = RIGHT;
    h.runFor(10);
    expect(h.state.sent[0]?.tick).toBe(SERVER_TICK_AT_CLIENT_ZERO + 0 + 3);
  });

  test("a direction change is sent in the tick it happens", () => {
    const h = harness();
    h.state.intent = RIGHT;
    h.runFor(300);
    h.state.intent = DOWN;
    h.runFor(200);
    const changeAt = h.state.sent.findIndex((m) => m.dy === 1);
    expect(changeAt).toBeGreaterThan(0);
    const before = h.state.sent[changeAt - 1];
    const first = h.state.sent[changeAt];
    expect(before?.dx).toBe(1);
    expect(first?.tick).toBe((before?.tick ?? 0) + 1);
  });

  test("a stop is sent on the stop tick and for 2 more ticks, then nothing", () => {
    const h = harness();
    h.state.intent = RIGHT;
    h.runFor(500);
    const lastMoving = h.state.sent.at(-1)?.tick ?? 0;
    h.state.intent = STILL;
    h.runFor(1000);
    const stops = h.state.sent.filter((m) => m.dx === 0 && m.dy === 0);
    expect(stops.map((m) => m.tick)).toEqual([lastMoving + 1, lastMoving + 2, lastMoving + 3]);
    expect(h.state.sent.at(-1)?.tick).toBe(lastMoving + 3);
  });

  test("standing still from the start sends nothing", () => {
    const h = harness();
    h.runFor(1000);
    expect(h.state.sent).toEqual([]);
  });

  test("never more than 20 messages in any one second while the direction flips every tick", () => {
    const h = harness();
    for (let i = 0; i < 90; i++) {
      h.state.intent = i % 2 === 0 ? RIGHT : DOWN;
      h.runFor(TICK_MS);
    }
    let worst = 0;
    for (const start of h.state.sentAt) {
      const inWindow = h.state.sentAt.filter((at) => at >= start && at < start + 1000).length;
      worst = Math.max(worst, inWindow);
    }
    expect(h.state.sent.length).toBeGreaterThan(60);
    expect(worst).toBeLessThanOrEqual(20);
  });

  test("more than 5 due ticks resync instead of running them in a burst", () => {
    const h = harness();
    h.state.intent = RIGHT;
    h.runFor(100);
    const before = h.state.sent.length;
    h.state.now += 2000;
    h.runner.run(h.state.now);
    expect(h.state.sent.length).toBe(before);
    h.runFor(100);
    const ticks = h.state.sent.map((m) => m.tick);
    const jump = (ticks[before] ?? 0) - (ticks[before - 1] ?? 0);
    expect(jump).toBeGreaterThan(5);
  });

  test("resync after a snapshot picks the tick to run from the clock again", () => {
    const h = harness();
    h.state.intent = RIGHT;
    h.runFor(200);
    h.runner.resync();
    h.state.sent.length = 0;
    h.runFor(10);
    expect(h.state.sent[0]?.tick).toBe(SERVER_TICK_AT_CLIENT_ZERO + Math.floor(h.state.now / TICK_MS) + 3);
  });

  test("a snapshot discards stop repeats from the previous timeline", () => {
    const h = harness();
    h.state.intent = RIGHT;
    h.runFor(10);
    h.state.intent = STILL;
    h.runner.resync();
    h.runFor(300);
    expect(h.state.sent).toHaveLength(1);
  });

  test("the predictor records exactly what was sent, null when nothing was sent", () => {
    const h = harness();
    h.runFor(100);
    h.state.intent = RIGHT;
    h.runFor(300);
    h.state.intent = STILL;
    h.runFor(600);
    for (const entry of h.state.recorded) {
      const sent = h.state.sent.find((m) => m.tick === entry.tick);
      expect(entry.input).toEqual(sent ? { dx: sent.dx, dy: sent.dy } : null);
    }
    expect(h.state.recorded.some((e) => e.input === null)).toBe(true);
    expect(h.state.recorded.some((e) => e.input?.dx === 1)).toBe(true);
  });

  test("when the socket is closed the tick is recorded as null", () => {
    const h = harness();
    h.state.socketOpen = false;
    h.state.intent = RIGHT;
    h.runFor(300);
    expect(h.state.sent).toEqual([]);
    expect(h.state.recorded.length).toBeGreaterThan(0);
    expect(h.state.recorded.every((e) => e.input === null)).toBe(true);
  });
});
