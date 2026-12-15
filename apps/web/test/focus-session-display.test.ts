import { describe, expect, test } from "bun:test";
import { focusSessionSummary, formatFocusElapsed } from "#src/lib/world/focus-session-display.ts";

describe("focus session display", () => {
  test("formats the elapsed free session clock", () => {
    expect(formatFocusElapsed(-1)).toBe("00:00");
    expect(formatFocusElapsed(59_999)).toBe("00:59");
    expect(formatFocusElapsed(60_000)).toBe("01:00");
    expect(formatFocusElapsed(3_661_000)).toBe("1:01:01");
  });

  test("summarizes the server's credited focus minutes", () => {
    expect(focusSessionSummary(0)).toBe("Phiên tập trung: chưa đầy 1 phút");
    expect(focusSessionSummary(59)).toBe("Phiên tập trung: 59 phút");
    expect(focusSessionSummary(75)).toBe("Phiên tập trung: 1 giờ 15 phút");
    expect(focusSessionSummary(120)).toBe("Phiên tập trung: 2 giờ");
  });
});
