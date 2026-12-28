import { describe, expect, test } from "bun:test";
import { ClockSync, LeadController, TICK_MS } from "#src/sim/index.ts";

describe("ClockSync", () => {
  test("reset takes the snapshot phase and waits for a fresh offset even after a faster old pong", () => {
    const clock = new ClockSync();
    clock.recordPong({ clientT: 0, t: 50_000, tick: 750 }, 0);
    clock.reset(55_000, 15);
    expect(clock.hasOffset).toBe(false);
    expect(clock.tickTime(0)).toBeCloseTo(54_000, 6);
    clock.recordPong({ clientT: 5000, t: 55_210, tick: 18 }, 5100);
    expect(clock.serverNow(5100)).toBeCloseTo(55_260, 6);
    expect(clock.tickTime(0)).toBeCloseTo(54_003, 6);
  });

  test("spec example: RTT 100, sample 3980, then 4020 gives offset 3992", () => {
    const clock = new ClockSync();
    clock.recordPong({ clientT: 1000, t: 5030, tick: 0 }, 1100);
    expect(clock.serverNow(1100)).toBeCloseTo(1100 + 3980, 6);
    clock.recordPong({ clientT: 2000, t: 6070, tick: 0 }, 2100);
    expect(clock.serverNow(0)).toBeCloseTo(3992, 6);
  });

  test("the sample with the smallest RTT among the last 4 pongs is used", () => {
    const clock = new ClockSync();
    clock.recordPong({ clientT: 1000, t: 5030, tick: 0 }, 1100);
    clock.recordPong({ clientT: 2000, t: 6500, tick: 0 }, 2400);
    expect(clock.serverNow(0)).toBeCloseTo(3980, 6);
  });

  test("tickPhase is a moving average with gain 0.3 and tickTime(k) = phase + k * TICK_MS", () => {
    const clock = new ClockSync();
    clock.recordTick(10_000 + 30 * TICK_MS, 30);
    clock.recordTick(10_000 + 60 * TICK_MS + 10, 60);
    expect(clock.tickTime(0)).toBeCloseTo(10_003, 6);
    expect(clock.tickTime(5)).toBeCloseTo(10_003 + 5 * TICK_MS, 6);
  });

  test("dueTicks runs at most 5 ticks per check and asks for a resync when further behind", () => {
    const clock = new ClockSync();
    clock.recordPong({ clientT: 0, t: 0, tick: 0 }, 0);
    expect(clock.dueTicks(0, 1, 3)).toEqual({ count: 3, resync: false });
    expect(clock.dueTicks(0, 3, 3)).toEqual({ count: 1, resync: false });
    expect(clock.dueTicks(0, 4, 3)).toEqual({ count: 0, resync: false });
    expect(clock.dueTicks(0, -2, 3)).toEqual({ count: 5, resync: true });
  });

  test("tick k is due when serverNow >= tickTime(k) - lead * TICK_MS", () => {
    const clock = new ClockSync();
    clock.recordPong({ clientT: 0, t: 0, tick: 0 }, 0);
    expect(clock.tickToRun(TICK_MS * 4 - 1, 3)).toBe(6);
    expect(clock.tickToRun(TICK_MS * 4, 3)).toBe(7);
  });
});

describe("LeadController", () => {
  test("reset discards the previous connection's late count and slack window", () => {
    const lead = new LeadController();
    lead.recordPong({ late: 2 });
    for (let i = 0; i < 9; i++) lead.recordPong({ late: 2, slackMs: 3 * TICK_MS + 1 });
    lead.reset();
    expect(lead.lead).toBe(3);
    expect(lead.recordPong({ late: 0, slackMs: 3 * TICK_MS + 1 })).toBe(3);
    lead.recordPong({ late: 2 });
    lead.reset();
    expect(lead.recordPong({ late: 1 })).toBe(4);
  });

  test("starts at 3 and goes up by one when late increases", () => {
    const lead = new LeadController();
    expect(lead.lead).toBe(3);
    expect(lead.recordPong({ late: 0, slackMs: 10 })).toBe(3);
    expect(lead.recordPong({ late: 1, slackMs: 10 })).toBe(4);
    expect(lead.recordPong({ late: 1, slackMs: 10 })).toBe(4);
    expect(lead.recordPong({ late: 3, slackMs: 10 })).toBe(5);
  });

  test("goes down by one after 10 pongs that all have slackMs > 3 * TICK_MS, then clears the window", () => {
    const lead = new LeadController();
    for (let i = 0; i < 9; i++) expect(lead.recordPong({ late: 0, slackMs: 3 * TICK_MS + 1 })).toBe(3);
    expect(lead.recordPong({ late: 0, slackMs: 3 * TICK_MS + 1 })).toBe(2);
    for (let i = 0; i < 9; i++) expect(lead.recordPong({ late: 0, slackMs: 3 * TICK_MS + 1 })).toBe(2);
    expect(lead.recordPong({ late: 0, slackMs: 3 * TICK_MS + 1 })).toBe(1);
    for (let i = 0; i < 20; i++) lead.recordPong({ late: 0, slackMs: 3 * TICK_MS + 1 });
    expect(lead.lead).toBe(1);
  });

  test("one pong with small or missing slack blocks the decrease", () => {
    const lead = new LeadController();
    for (let i = 0; i < 9; i++) lead.recordPong({ late: 0, slackMs: 1000 });
    lead.recordPong({ late: 0, slackMs: 3 * TICK_MS });
    expect(lead.lead).toBe(3);
    for (let i = 0; i < 9; i++) lead.recordPong({ late: 0, slackMs: 1000 });
    lead.recordPong({ late: 0 });
    expect(lead.lead).toBe(3);
  });

  test("lead never exceeds 12", () => {
    const lead = new LeadController();
    for (let late = 1; late <= 30; late++) lead.recordPong({ late });
    expect(lead.lead).toBe(12);
  });
});
