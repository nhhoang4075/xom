import { describe, expect, test } from "bun:test";
import { FrameRateWatch } from "#src/media/frame-rate-watch.ts";

function run(watch: FrameRateWatch, fps: number, from: number, seconds: number, running = true): boolean {
  let slow = false;
  for (let second = 1; second <= seconds; second++) {
    for (let i = 0; i < fps; i++) watch.frame();
    slow = watch.check(from + second * 1000, running) || slow;
  }
  return slow;
}

describe("FrameRateWatch (F-MED-04)", () => {
  test("24 FPS is kept, 23 FPS and a stalled camera are too slow", () => {
    expect(run(new FrameRateWatch(), 24, 0, 30)).toBe(false);
    expect(run(new FrameRateWatch(), 23, 0, 10)).toBe(true);
    expect(run(new FrameRateWatch(), 0, 0, 10)).toBe(true);
  });

  test("the start-up seconds are not measured", () => {
    const watch = new FrameRateWatch();
    expect(run(watch, 2, 0, 3)).toBe(false);
    expect(run(watch, 30, 3_000, 20)).toBe(false);
  });

  test("a hidden page or a camera that is off is not measured", () => {
    const watch = new FrameRateWatch();
    expect(run(watch, 30, 0, 4)).toBe(false);
    expect(run(watch, 1, 4_000, 60, false)).toBe(false);
    expect(run(watch, 30, 64_000, 20)).toBe(false);
  });
});
