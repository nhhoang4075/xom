import { describe, expect, test } from "bun:test";
import {
  clock,
  FocusMirror,
  type FocusSessionView,
  focusChip,
  focusDuration,
  focusStartError,
  focusSummary,
  isFocusCheckKey,
} from "#src/lib/world/focus-state.ts";
import { WorldModel } from "#src/lib/world/model.ts";

const uid = (n: number) => `0198b000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const MIN = 60_000;
const T0 = 1_800_000_000_000;

const session = (n: number, rhythm: FocusSessionView["rhythm"] = "free", zone: string | null = null) => ({
  focusSessionId: uid(n),
  rhythm,
  startedAt: T0,
  zoneRhythmZoneId: zone,
  nextCheckAt: T0 + 60 * MIN,
});
const started = (n: number) => ({ type: "focus:started" as const, focusSession: session(n), t: T0 });
const check = (n: number, checkId: number) => ({
  type: "focus:check" as const,
  focusSessionId: uid(n),
  checkId: uid(checkId),
  deadline: T0 + 70 * MIN,
  t: T0 + 60 * MIN,
});
const ended = (n: number, reason: "stopped" | "check_missed" | "disconnected" | "replaced") => ({
  type: "focus:ended" as const,
  focusSessionId: uid(n),
  reason,
  startedAt: T0,
  endedAt: T0 + 75 * MIN,
  focusedMinutes: 75,
  t: T0 + 75 * MIN,
});

describe("focus mirror", () => {
  test("follows started, check and ended, and a repeated check does not duplicate", () => {
    const f = new FocusMirror();
    expect(f.apply(started(1))).toBe(true);
    expect(f.session?.focusSessionId).toBe(uid(1));
    expect(f.apply(check(1, 10))).toBe(true);
    expect(f.apply(check(1, 10))).toBe(false);
    expect(f.pendingCheck(T0 + 65 * MIN)?.checkId).toBe(uid(10));
    expect(f.pendingCheck(T0 + 70 * MIN)).toBeNull();
    f.apply(ended(1, "check_missed"));
    expect(f.session).toBeNull();
    expect(f.check).toBeNull();
    expect(f.ended?.reason).toBe("check_missed");
  });

  test("answering clears the card and hands back the ids to confirm", () => {
    const f = new FocusMirror();
    f.apply(started(1));
    f.apply(check(1, 10));
    expect(f.answerCheck()).toEqual({ focusSessionId: uid(1), checkId: uid(10), deadline: T0 + 70 * MIN });
    expect(f.pendingCheck(T0)).toBeNull();
    expect(f.answerCheck()).toBeNull();
  });

  test("a session replaced from another tab shows the new one and no summary", () => {
    const f = new FocusMirror();
    f.apply(started(1));
    f.apply(check(1, 10));
    f.apply(ended(1, "replaced"));
    f.apply(started(2));
    expect(f.session?.focusSessionId).toBe(uid(2));
    expect(f.ended).toBeNull();
    expect(f.check).toBeNull();
    expect(f.apply(check(1, 11))).toBe(false);
  });

  test("a snapshot after reconnect restores the session and drops a check of another session", () => {
    const f = new FocusMirror();
    f.apply(started(1));
    f.apply(check(1, 10));
    f.snapshot(session(1));
    expect(f.check?.checkId).toBe(uid(10));
    f.snapshot(null);
    expect(f.session).toBeNull();
    expect(f.check).toBeNull();
  });

  test("the world model routes focus messages to the mirror", () => {
    const model = new WorldModel();
    expect(model.apply(started(1), 0)).toBe("state");
    expect(model.focus.session?.focusSessionId).toBe(uid(1));
    expect(model.apply(check(2, 10), 0)).toBe("none");
  });
});

describe("focus chip", () => {
  test("free counts up from the server start time", () => {
    expect(focusChip(session(1), null, T0 + 5 * MIN + 7_000)).toEqual({
      phase: "work",
      text: "5:07",
      countsDown: false,
    });
    expect(focusChip(session(1), null, T0 + 75 * MIN).text).toBe("1:15:00");
  });

  test("25/5 counts down the work phase, then shows the break in its own label", () => {
    expect(focusChip(session(1, "25_5"), null, T0 + 10 * MIN)).toEqual({
      phase: "work",
      text: "15:00",
      countsDown: true,
    });
    expect(focusChip(session(1, "25_5"), null, T0 + 27 * MIN)).toEqual({
      phase: "break",
      text: "Nghỉ 5 phút",
      countsDown: true,
    });
    expect(focusChip(session(1, "50_10"), null, T0 + 55 * MIN).text).toBe("Nghỉ 10 phút");
  });

  test("a session in a zone rhythm follows the zone's cycle", () => {
    const zone = uid(50);
    const zoneRhythm = {
      zoneId: zone,
      rhythm: "25_5" as const,
      startedAt: T0 - 20 * MIN,
      startedBy: uid(51),
      phase: "work" as const,
      phaseEndsAt: T0 + 5 * MIN,
      participantIds: [],
    };
    expect(focusChip(session(1, "25_5", zone), zoneRhythm, T0 + MIN).text).toBe("4:00");
  });
});

describe("focus texts", () => {
  test("durations, summaries and errors read in plain Vietnamese", () => {
    expect(clock(59_999)).toBe("0:59");
    expect(focusDuration(15)).toBe("15 phút");
    expect(focusDuration(60)).toBe("1 giờ");
    expect(focusDuration(75)).toBe("1 giờ 15 phút");
    expect(focusSummary(ended(1, "stopped"))).toBe("Phiên tập trung · 1 giờ 15 phút");
    expect(focusSummary(ended(1, "check_missed"))).toContain("không có xác nhận");
    expect(focusStartError("focus_active")).toBe("Bạn đang trong một phiên tập trung rồi");
  });

  test("only a plain Enter answers the check", () => {
    expect(isFocusCheckKey({ code: "Enter" })).toBe(true);
    expect(isFocusCheckKey({ code: "NumpadEnter" })).toBe(true);
    expect(isFocusCheckKey({ code: "Enter", shiftKey: true })).toBe(false);
    expect(isFocusCheckKey({ code: "Enter", repeat: true })).toBe(false);
    expect(isFocusCheckKey({ code: "Space" })).toBe(false);
  });
});
