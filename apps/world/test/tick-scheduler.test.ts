import { describe, expect, test } from "bun:test";
import { createTickScheduler } from "#src/tick-scheduler.ts";

const TICK = 1000 / 15;

function makeHarness(jitterMs: (index: number) => number = () => 0) {
  let clock = 1000;
  let pending: { at: number; callback: () => void } | undefined;
  const ranAt: number[] = [];
  let timers = 0;
  const delays: number[] = [];
  const scheduler = createTickScheduler({
    tickMs: TICK,
    now: () => clock,
    setTimer: (callback, delayMs) => {
      delays.push(delayMs);
      pending = { at: clock + delayMs + jitterMs(timers++), callback };
      return pending;
    },
    clearTimer: () => {
      pending = undefined;
    },
    onTick: () => ranAt.push(clock),
  });
  const fireNext = () => {
    const timer = pending;
    if (!timer) throw new Error("no timer");
    pending = undefined;
    clock = Math.max(clock, timer.at);
    timer.callback();
  };
  return {
    scheduler,
    ranAt,
    delays,
    fireNext,
    setClock: (t: number) => (clock = t),
    delay: () => (pending ? pending.at - clock : null),
  };
}

describe("createTickScheduler", () => {
  test("tick n runs at start + n * TICK_MS", () => {
    const h = makeHarness();
    h.scheduler.start();
    for (let i = 0; i < 30; i++) h.fireNext();
    for (const [i, at] of h.ranAt.entries()) expect(at).toBeCloseTo(1000 + (i + 1) * TICK, 6);
  });

  test("lateness does not accumulate: a 20 ms late timer is followed by a shorter delay", () => {
    const h = makeHarness((index) => (index % 2 === 0 ? 20 : 0));
    h.scheduler.start();
    for (let i = 0; i < 40; i++) h.fireNext();
    const last = h.ranAt[h.ranAt.length - 1] ?? 0;
    expect(Math.abs(last - (1000 + 40 * TICK))).toBeLessThan(25);
    expect(h.ranAt.length).toBe(40);
  });

  test("the delay is max(0, due - now)", () => {
    const h = makeHarness();
    h.scheduler.start();
    expect(h.delays[0]).toBeCloseTo(TICK, 6);
    h.setClock(1000 + 2 * TICK + 10);
    h.fireNext();
    expect(h.delays[1]).toBe(0);
  });

  test("more than 5 ticks late resets the start time instead of running a burst", () => {
    const h = makeHarness();
    h.scheduler.start();
    h.fireNext();
    h.setClock(1000 + 20 * TICK);
    h.fireNext();
    expect(h.delay()).toBeCloseTo(TICK, 6);
    h.fireNext();
    expect(h.ranAt[2]).toBeCloseTo(1000 + 21 * TICK, 6);
  });

  test("stop prevents further ticks", () => {
    const h = makeHarness();
    h.scheduler.start();
    h.fireNext();
    h.scheduler.stop();
    expect(h.delay()).toBeNull();
    expect(h.ranAt.length).toBe(1);
  });
});
