import { describe, expect, test } from "bun:test";
import { fullJitterDelay } from "#src/rules/backoff.ts";

// Giá trị lấy từ spec/04-realtime.md §2 (dòng "Nối lại"): chờ ngẫu nhiên 0..min(30 s, 500 ms × 2^n).
const spec = { baseMs: 500, capMs: 30_000 };
const at = (random: number) => (n: number) => fullJitterDelay(n, { ...spec, random: () => random });

describe("fullJitterDelay (spec/04 §2: 0..min(30 s, 500 ms × 2^n))", () => {
  test("random = 0 always waits 0", () => {
    for (const n of [0, 1, 5, 6, 20]) expect(at(0)(n)).toBe(0);
  });

  test("random just below 1 reaches min(cap, base × 2^n)", () => {
    const hi = at(0.999999);
    expect(hi(0)).toBe(500);
    expect(hi(1)).toBe(1000);
    expect(hi(2)).toBe(2000);
    expect(hi(5)).toBe(16_000);
    expect(at(1)(5)).toBe(16_000);
  });

  test("the cap (30 s) wins over base × 2^n for large n", () => {
    expect(at(1)(6)).toBe(30_000); // 500 × 64 = 32 000 > 30 000
    expect(at(1)(7)).toBe(30_000);
    expect(at(1)(1000)).toBe(30_000); // 2 ** 1000 stays finite in a double; the min() still caps it
  });

  test("random = 0.5 waits half of the window", () => {
    expect(at(0.5)(0)).toBe(250);
    expect(at(0.5)(2)).toBe(1000);
    expect(at(0.5)(10)).toBe(15_000);
  });

  test("a negative attempt counts as 0", () => {
    expect(at(1)(-1)).toBe(500);
    expect(at(1)(-100)).toBe(500);
  });

  test("uses Math.random when no random is given, always inside 0..window", () => {
    for (let i = 0; i < 200; i++) {
      const d = fullJitterDelay(3, spec);
      expect(d).toBeGreaterThanOrEqual(0);
      expect(d).toBeLessThanOrEqual(4000);
    }
  });

  test("works for the event bus numbers: base 30 s, cap 10 min", () => {
    const bus = (n: number) => fullJitterDelay(n, { baseMs: 30_000, capMs: 600_000, random: () => 1 });
    expect(bus(0)).toBe(30_000);
    expect(bus(1)).toBe(60_000);
    expect(bus(3)).toBe(240_000);
    expect(bus(5)).toBe(600_000); // 30 s × 32 = 960 s > 10 min
  });
});
