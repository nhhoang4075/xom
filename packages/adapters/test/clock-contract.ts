import { describe, expect, test } from "bun:test";
import type { Clock } from "@xom/core/ports/clock";

/**
 * Bộ contract test tái sử dụng cho port {@link Clock}.
 * Bất kỳ adapter nào (systemClock, FakeClock...) đều phải vượt qua bộ test này.
 */
export function testClockContract(name: string, makeClock: () => Clock) {
  describe(`Clock contract: ${name}`, () => {
    test("returns a valid Date instance and time does not go backward", async () => {
      const clock = makeClock();
      const first = clock.now();
      expect(first).toBeInstanceOf(Date);
      expect(Number.isNaN(first.getTime())).toBe(false);

      await new Promise((r) => setTimeout(r, 2));
      const second = clock.now();
      expect(second.getTime()).toBeGreaterThanOrEqual(first.getTime());
    });
  });
}
