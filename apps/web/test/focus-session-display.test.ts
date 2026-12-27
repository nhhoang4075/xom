import { describe, expect, test } from "bun:test";
import {
  focusClock,
  focusDurationText,
  focusRewardNotice,
  formatFocusElapsed,
  isFocusCoinReward,
  joinedRhythmBreak,
  joinsRhythmOnEntry,
  PendingFocusSummary,
  zoneRhythmNotice,
} from "#src/lib/world/focus-session-display.ts";

describe("focus session display", () => {
  test("formats the elapsed free session clock", () => {
    expect(formatFocusElapsed(-1)).toBe("00:00");
    expect(formatFocusElapsed(59_999)).toBe("00:59");
    expect(formatFocusElapsed(60_000)).toBe("01:00");
    expect(formatFocusElapsed(3_661_000)).toBe("1:01:01");
  });

  test("summarizes the server's credited focus minutes", () => {
    expect(focusDurationText(0)).toBe("chưa đầy 1 phút");
    expect(focusDurationText(59)).toBe("59 phút");
    expect(focusDurationText(75)).toBe("1 giờ 15 phút");
    expect(focusDurationText(120)).toBe("2 giờ");
  });

  const session = (rhythm: "free" | "25_5" | "50_10", zoneRhythmZoneId: string | null = null) => ({
    focusSessionId: "f1",
    rhythm,
    startedAt: 0,
    zoneRhythmZoneId,
    nextCheckAt: 3_600_000,
  });
  const minute = 60_000;

  test("a free session counts up without a phase label", () => {
    expect(focusClock(session("free"), null, 90_000)).toEqual({
      text: "01:30",
      label: null,
      phase: "work",
      countdown: false,
    });
  });

  test("a rhythm session counts down the work phase, then the break", () => {
    expect(focusClock(session("25_5"), null, 10 * minute)).toEqual({
      text: "15:00",
      label: "Tập trung",
      phase: "work",
      countdown: true,
    });
    expect(focusClock(session("25_5"), null, 27 * minute)).toEqual({
      text: "03:00",
      label: "Nghỉ",
      phase: "break",
      countdown: true,
    });
  });

  test("a session in a shared rhythm follows the zone's cycle", () => {
    const zoneRhythm = {
      zoneId: "z1",
      rhythm: "50_10" as const,
      startedAt: 10 * minute,
      startedBy: "u1",
      phase: "work" as const,
      phaseEndsAt: 60 * minute,
      participantIds: ["u1"],
    };
    expect(focusClock(session("free", "z1"), zoneRhythm, 20 * minute).text).toBe("40:00");
    expect(focusClock(session("free", "z2"), zoneRhythm, 20 * minute).label).toBeNull();
  });

  test("the room notice names the rhythm and the time left", () => {
    const zoneRhythm = {
      zoneId: "z1",
      rhythm: "50_10" as const,
      startedAt: 0,
      startedBy: "u1",
      phase: "work" as const,
      phaseEndsAt: 50 * minute,
      participantIds: [],
    };
    expect(zoneRhythmNotice(zoneRhythm, 27 * minute)).toBe("Nhịp 50/10 · còn 23 phút");
    expect(zoneRhythmNotice(zoneRhythm, 55 * minute)).toBe("Nghỉ · còn 5 phút");
  });

  test("the reward notice states the Xu earned", () => {
    expect(focusRewardNotice(15)).toBe("+15 Xu · phiên tập trung");
  });
});

describe("isFocusCoinReward", () => {
  const coin = {
    type: "wallet:changed",
    owner: "user",
    ownerId: "u1",
    ledgerEntryId: "e1",
    currency: "coin",
    balance: 10,
    delta: 1,
    reason: "focus",
    t: 0,
  } as const;

  test("counts only the personal Xu of a focus reward", () => {
    expect(isFocusCoinReward(coin)).toBe(true);
    expect(isFocusCoinReward({ ...coin, currency: "xp" })).toBe(false);
    expect(isFocusCoinReward({ ...coin, owner: "space" })).toBe(false);
    expect(isFocusCoinReward({ ...coin, reason: "purchase" })).toBe(false);
    expect(isFocusCoinReward({ ...coin, delta: -1 })).toBe(false);
  });
});

describe("joinedRhythmBreak (02 §4.2)", () => {
  const minute = 60_000;
  const rhythm = {
    zoneId: "zone-1",
    rhythm: "50_10" as const,
    startedAt: 0,
    startedBy: "u1",
    phase: "break" as const,
    phaseEndsAt: 60 * minute,
    participantIds: ["u1"],
  };

  test("is the running break for a person who joined", () => {
    expect(joinedRhythmBreak(rhythm, "u1", 50 * minute)).toEqual({ zoneId: "zone-1", endsAt: 60 * minute });
    expect(joinedRhythmBreak(rhythm, "u1", 60 * minute - 1)).not.toBeNull();
  });

  test("is nothing for someone who did not join, or without a rhythm", () => {
    expect(joinedRhythmBreak(rhythm, "u2", 55 * minute)).toBeNull();
    expect(joinedRhythmBreak(rhythm, null, 55 * minute)).toBeNull();
    expect(joinedRhythmBreak(null, "u1", 55 * minute)).toBeNull();
  });

  test("ends on the clock even before the server says work resumed, and starts only when both agree", () => {
    expect(joinedRhythmBreak(rhythm, "u1", 60 * minute)).toBeNull();
    expect(joinedRhythmBreak({ ...rhythm, phase: "work" }, "u1", 55 * minute)).toBeNull();
  });
});

describe("pending focus summary", () => {
  test("ending another session supersedes the older timer", async () => {
    const pending = new PendingFocusSummary();
    const shown: unknown[] = [];
    pending.start(25, 1, (summary) => shown.push(summary));
    pending.start(0, 15, (summary) => shown.push(summary));
    await Bun.sleep(25);
    expect(shown).toEqual([{ minutes: 0, xu: null }]);
    expect(pending.take()).toBeNull();
  });

  test("reward takes the latest pending minutes, including zero, and cancels its timer", async () => {
    const pending = new PendingFocusSummary();
    const shown: unknown[] = [];
    pending.start(25, 1, (summary) => shown.push(summary));
    pending.start(0, 5, (summary) => shown.push(summary));
    expect(pending.take()).toBe(0);
    await Bun.sleep(15);
    expect(shown).toEqual([]);
    expect(pending.take()).toBeNull();
  });

  test("cleanup cancels any pending summary", async () => {
    const pending = new PendingFocusSummary();
    const shown: unknown[] = [];
    pending.start(30, 1, (summary) => shown.push(summary));
    pending.cancel();
    await Bun.sleep(10);
    expect(shown).toEqual([]);
    expect(pending.take()).toBeNull();
  });
});

describe("joining a shared rhythm on entry", () => {
  const rhythm = {
    zoneId: "z1",
    rhythm: "25_5" as const,
    startedAt: 0,
    startedBy: "u1",
    phase: "work" as const,
    phaseEndsAt: 25 * 60_000,
    participantIds: ["u1"],
  };

  test("happens only with the setting always, a running rhythm and a person outside it", () => {
    expect(joinsRhythmOnEntry("always", rhythm, "u2")).toBe(true);
    expect(joinsRhythmOnEntry("ask", rhythm, "u2")).toBe(false);
    expect(joinsRhythmOnEntry("never", rhythm, "u2")).toBe(false);
    expect(joinsRhythmOnEntry("always", null, "u2")).toBe(false);
    expect(joinsRhythmOnEntry("always", rhythm, "u1")).toBe(false);
    expect(joinsRhythmOnEntry("always", rhythm, null)).toBe(false);
  });
});
