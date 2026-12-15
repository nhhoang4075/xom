import { expect, test } from "bun:test";
import { restDelayMs } from "#src/npc/wander.ts";

test("NPC rests between 2.5 and 40 seconds with mostly short pauses", () => {
  const samples = Array.from({ length: 2000 }, () => restDelayMs());
  expect(Math.min(...samples)).toBeGreaterThanOrEqual(2500);
  expect(Math.max(...samples)).toBeLessThan(40_000);
  const short = samples.filter((ms) => ms < 7000).length / samples.length;
  const long = samples.filter((ms) => ms >= 18_000).length / samples.length;
  expect(short).toBeGreaterThan(0.4);
  expect(short).toBeLessThan(0.6);
  expect(long).toBeGreaterThan(0.08);
  expect(long).toBeLessThan(0.22);
});

test("the pause length follows the random draw", () => {
  expect(restDelayMs(() => 0)).toBe(2500);
  expect(restDelayMs(() => 0.99)).toBeGreaterThan(18_000);
});
