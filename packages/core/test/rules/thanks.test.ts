import { expect, test } from "bun:test";
import { thanksCapReached, thanksCoPresence } from "#src/rules/economy.ts";

test("daily give, pair and receive limits", () => {
  expect(thanksCapReached(4, 1, 9, false)).toBe(false);
  expect(thanksCapReached(5, 0, 0, false)).toBe(true);
  expect(thanksCapReached(0, 2, 0, false)).toBe(true);
  expect(thanksCapReached(0, 0, 10, false)).toBe(true);
  expect(thanksCapReached(0, 0, 5, true)).toBe(true);
  expect(thanksCapReached(0, 0, 4, true)).toBe(false);
});
test("same zone requires overlap during recent five minutes", () => {
  const visit = (enteredAt: number, leftAt: number | null, zoneId = "z") => ({ zoneId, enteredAt, leftAt });
  const t = 1000000;
  expect(thanksCoPresence([visit(t - 200000, t - 180000)], [visit(t - 100000, t)], t)).toBeUndefined();
  expect(
    thanksCoPresence([visit(t - 400000, t - 301000)], [visit(t - 400000, t - 301000)], t),
  ).toBeUndefined();
  expect(thanksCoPresence([visit(t - 1000, null)], [visit(t - 1000, null, "other")], t)).toBeUndefined();
  expect(thanksCoPresence([visit(t - 1000, null)], [visit(t - 2000, null)], t)).toBe("z");
});
