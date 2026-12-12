import { describe, expect, test } from "bun:test";
import { UNSTUCK_COOLDOWN_MS } from "@xom/core/rules/unstuck";
import {
  changePositionButtonLabel,
  changePositionCooldownAfterRetry,
  changePositionCooldownSeconds,
  changePositionCooldownStartedAt,
} from "#src/lib/world/change-position-cooldown.ts";
import { changePositionStateAfterSocketClose } from "#src/lib/world/change-position-state.ts";

describe("change-position cooldown", () => {
  test("uses the core cooldown and rounds remaining time up to seconds", () => {
    const until = changePositionCooldownStartedAt(0, 0);

    expect(UNSTUCK_COOLDOWN_MS).toBe(10_000);
    expect(changePositionCooldownSeconds(until, 0)).toBe(10);
    expect(changePositionButtonLabel(10)).toBe("Đổi vị trí (10 giây)");
  });

  test("uses a larger server retry wait and labels the remaining seconds", () => {
    const until = changePositionCooldownAfterRetry(10_000, 10_000, 3_200);

    expect(changePositionCooldownSeconds(until, 10_000)).toBe(4);
    expect(changePositionButtonLabel(4)).toBe("Đổi vị trí (4 giây)");
  });
});

describe("change-position socket close", () => {
  test("clears a pending request and leaves the waiting state", () => {
    expect(
      changePositionStateAfterSocketClose({
        clientMsgId: "pending-message",
        waiting: true,
        error: null,
      }),
    ).toEqual({ clientMsgId: null, waiting: false, error: "Mất kết nối, thử lại sau" });
  });
});
