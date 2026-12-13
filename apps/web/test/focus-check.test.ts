import { describe, expect, test } from "bun:test";
import type { FocusSessionBrief } from "@xom/protocol";
import { type FocusCheck, focusCheckAfterRefresh, pendingFocusCheck } from "#src/lib/world/focus-check.ts";

const hour = 3_600_000;
const tenMinutes = 600_000;

const session: FocusSessionBrief = {
  focusSessionId: "focus-1",
  startedAt: 0,
  rhythm: "free",
  zoneRhythmZoneId: null,
  nextCheckAt: hour,
};

const check: FocusCheck = {
  type: "focus:check",
  focusSessionId: session.focusSessionId,
  checkId: "check-1",
  t: hour,
  deadline: hour + tenMinutes,
};

describe("focus check-in", () => {
  test("uses one card for replayed checks and ignores older messages", () => {
    expect(pendingFocusCheck(null, check)).toBe(check);
    expect(pendingFocusCheck(check, { ...check, t: hour + 1 })).toBe(check);
    expect(pendingFocusCheck(check, { ...check, checkId: "older", t: hour - 1 })).toBe(check);
    expect(pendingFocusCheck(check, { ...check, checkId: "newer", t: hour + 1 }).checkId).toBe("newer");
  });

  test("clears the check across tabs when the server refreshes its next deadline", () => {
    const refreshed = { ...session, nextCheckAt: 2 * hour };
    expect(focusCheckAfterRefresh(check, session, refreshed, hour + 1)).toBeNull();
    expect(focusCheckAfterRefresh(check, session, refreshed, hour - 1)).toBe(check);
  });

  test("does not mistake a rhythm change for an answer", () => {
    const changed = { ...session, rhythm: "25_5" as const, nextCheckAt: check.deadline };
    expect(focusCheckAfterRefresh(check, session, changed, hour + 1)).toBe(check);
  });

  test("handles confirmations next to the session cap and clears replacements", () => {
    const capped = { ...session, nextCheckAt: check.deadline };
    expect(focusCheckAfterRefresh(check, capped, capped, hour + 1)).toBeNull();
    expect(focusCheckAfterRefresh(check, session, { ...session, focusSessionId: "new" }, hour)).toBeNull();
  });
});
