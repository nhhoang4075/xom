import { describe, expect, test } from "bun:test";
import {
  FOCUS_MAX_MS,
  focusAdvance,
  focusApply,
  focusMinutesByDay,
  focusNextDeadline,
  focusStatsByDay,
  focusStatsFirstDay,
  FOCUS_CHECK_INTERVAL_MS as H,
  rhythmPhaseAt,
  startFocus,
  FOCUS_CHECK_TIMEOUT_MS as T,
  treeOutcome,
  workMsBetween,
  zoneRhythmShouldStop,
} from "#src/rules/focus.ts";

const M = 60_000;

describe("focus session state machine", () => {
  test("check-in after 60 minutes; answering continues the session", () => {
    let s = startFocus(0);
    expect(focusNextDeadline(s)).toBe(H);
    s = focusAdvance(s, H);
    expect(s.status).toBe("checking");
    s = focusApply(s, { type: "answer", t: H + 3 * M });
    expect(s).toEqual({ status: "active", startedAt: 0, lastConfirmedAt: H + 3 * M });
  });
  test("no answer for 10 minutes: ends at the last confirmation", () => {
    let s = focusApply(startFocus(0), { type: "answer", t: 30 * M });
    s = focusAdvance(s, 30 * M + H + T);
    expect(s).toEqual({ status: "ended", startedAt: 0, endedAt: 30 * M, endReason: "check_missed" });
  });
  test("9 minutes 59 seconds still waiting", () => {
    const s = focusAdvance(startFocus(0), H + T - 1);
    expect(s.status).toBe("checking");
  });
  test("stop: counted up to the stop time", () => {
    const s = focusApply(startFocus(0), { type: "stop", t: 40 * M });
    expect(s).toEqual({ status: "ended", startedAt: 0, endedAt: 40 * M, endReason: "stopped" });
  });
  test("disconnect for under 2 minutes, then reconnect: session continues", () => {
    let s = focusApply(startFocus(0), { type: "disconnect", t: 10 * M });
    s = focusApply(s, { type: "reconnect", t: 11 * M });
    expect(s.status).toBe("active");
  });
  test("disconnect for over 2 minutes: ends at the disconnect time", () => {
    const lost = focusApply(startFocus(0), { type: "disconnect", t: 10 * M });
    expect(focusAdvance(lost, 12 * M).status).toBe("disconnected");
    const s = focusAdvance(lost, 12 * M + 1);
    expect(s).toEqual({ status: "ended", startedAt: 0, endedAt: 10 * M, endReason: "disconnected" });
  });
  test("an answer while disconnected confirms an open check-in and clears it", () => {
    let s = focusAdvance(startFocus(0), H + M);
    s = focusApply(s, { type: "disconnect", t: H + 2 * M });
    s = focusApply(s, { type: "answer", t: H + 3 * M });
    expect(s).toEqual({
      status: "disconnected",
      startedAt: 0,
      lastConfirmedAt: H + 3 * M,
      disconnectedAt: H + 2 * M,
      checkSentAt: null,
    });
    expect(focusApply(s, { type: "reconnect", t: H + 4 * M })).toEqual({
      status: "active",
      startedAt: 0,
      lastConfirmedAt: H + 3 * M,
    });
  });
  test("disconnect during a check-in: ends at the last confirmation", () => {
    let s = focusAdvance(startFocus(0), H + M);
    s = focusApply(s, { type: "disconnect", t: H + 2 * M });
    s = focusAdvance(s, H + 5 * M);
    expect(s).toEqual({ status: "ended", startedAt: 0, endedAt: 0, endReason: "disconnected" });
  });
  test("starting another session: replaced", () => {
    expect(focusApply(startFocus(0), { type: "replaced", t: 5 * M })).toMatchObject({
      endReason: "replaced",
      endedAt: 5 * M,
    });
  });
  test("at most 12 hours", () => {
    let s = startFocus(0);
    for (let t = H; t < FOCUS_MAX_MS; t += H) s = focusApply(s, { type: "answer", t: t + M });
    s = focusAdvance(s, FOCUS_MAX_MS + T);
    expect(s.status).toBe("ended");
    if (s.status === "ended") expect(s.endedAt).toBeLessThanOrEqual(FOCUS_MAX_MS);
  });
  test("events after the end change nothing", () => {
    const e = focusApply(startFocus(0), { type: "stop", t: M });
    expect(focusApply(e, { type: "answer", t: 2 * M })).toBe(e);
    expect(focusNextDeadline(e)).toBeNull();
  });
});

describe("rhythm", () => {
  test("pha 25/5", () => {
    expect(rhythmPhaseAt("25_5", 0, 0)).toEqual({ phase: "work", cycle: 0, phaseEndsAt: 25 * M });
    expect(rhythmPhaseAt("25_5", 0, 25 * M)).toEqual({ phase: "break", cycle: 0, phaseEndsAt: 30 * M });
    expect(rhythmPhaseAt("50_10", 0, 61 * M)).toEqual({ phase: "work", cycle: 1, phaseEndsAt: 110 * M });
    expect(rhythmPhaseAt("free", 0, 999 * M).phase).toBe("work");
  });
  test("break time is not counted; joining mid-way counts from the join time", () => {
    expect(workMsBetween("25_5", 0, 0, 60 * M)).toBe(50 * M);
    expect(workMsBetween("25_5", 0, 20 * M, 35 * M)).toBe(10 * M);
    expect(workMsBetween("free", 0, 0, 7 * M)).toBe(7 * M);
    expect(workMsBetween("50_10", 0, 5 * M, 5 * M)).toBe(0);
  });
  test("a session crossing midnight in Vietnam is split by day", () => {
    const midnight = Date.parse("2026-10-17T17:00:00Z");
    const r = focusMinutesByDay({
      rhythm: "free",
      anchor: midnight - 30 * M,
      from: midnight - 30 * M,
      to: midnight + 20 * M,
      tz: "Asia/Ho_Chi_Minh",
    });
    expect(r.map((x) => x.minutes)).toEqual([30, 20]);
    expect(r[1]!.day).toBe(r[0]!.day + 1);
  });
  test("same session, different time zone: different day boundary", () => {
    const midnightVn = Date.parse("2026-10-17T17:00:00Z");
    const base = {
      rhythm: "free" as const,
      anchor: midnightVn - 30 * M,
      from: midnightVn - 30 * M,
      to: midnightVn + 20 * M,
    };
    expect(focusMinutesByDay({ ...base, tz: "America/New_York" }).map((x) => x.minutes)).toEqual([50]);
    expect(focusMinutesByDay({ ...base, tz: "UTC" }).map((x) => x.minutes)).toEqual([50]);
    const mid = Date.parse("2026-10-18T04:00:00Z");
    const r = focusMinutesByDay({
      rhythm: "free",
      anchor: mid - 40 * M,
      from: mid - 40 * M,
      to: mid + 15 * M,
      tz: "America/New_York",
    });
    expect(r.map((x) => x.minutes)).toEqual([40, 15]);
  });
  test("a session crossing a 25-hour day in New_York: split exactly at local 00:00", () => {
    const from = Date.parse("2026-11-02T04:30:00Z");
    const r = focusMinutesByDay({
      rhythm: "free",
      anchor: from,
      from,
      to: from + 60 * M,
      tz: "America/New_York",
    });
    expect(r.map((x) => x.minutes)).toEqual([30, 30]);
  });
  test("shared rhythm stops by itself", () => {
    expect(zoneRhythmShouldStop({ startedAt: 0, now: M, participantsInZone: 0 })).toBe(true);
    expect(zoneRhythmShouldStop({ startedAt: 0, now: M, participantsInZone: 2 })).toBe(false);
    expect(zoneRhythmShouldStop({ startedAt: 0, now: 8 * 60 * M, participantsInZone: 2 })).toBe(true);
  });
});

test("garden tree", () => {
  expect(treeOutcome("stopped", 25)).toBe("grown");
  expect(treeOutcome("stopped", 24)).toBe("wilted");
  expect(treeOutcome("check_missed", 90)).toBe("wilted");
  expect(treeOutcome("disconnected", 10)).toBeNull();
  expect(treeOutcome("disconnected", 30)).toBe("grown");
  expect(treeOutcome("replaced", 5)).toBeNull();
});

describe("focus reward work by local day", () => {
  test("counts work from every rhythm segment and excludes scheduled breaks", () => {
    const from = Date.parse("2026-12-13T16:34:00Z");
    const switchAt = from + 26 * M;
    const to = switchAt + 4 * M;
    expect(
      focusMinutesByDay({
        segments: [
          { rhythm: "25_5", anchorAt: from, startedAt: from },
          { rhythm: "free", anchorAt: switchAt, startedAt: switchAt },
        ],
        from,
        to,
        timeZoneAt: () => "Asia/Ho_Chi_Minh",
      }).map(({ minutes }) => minutes),
    ).toEqual([25, 4]);
  });

  test("switches to the effective timezone at the prior zone's midnight", () => {
    const boundary = Date.parse("2026-12-13T17:00:00Z");
    const from = boundary - 3 * M;
    const to = boundary + 8 * 60 * M;
    const parts = focusMinutesByDay({
      segments: [{ rhythm: "free", anchorAt: from, startedAt: from }],
      from,
      to,
      timeZoneAt: (at) => (at < boundary ? "Asia/Ho_Chi_Minh" : "UTC"),
    });
    expect(parts.map(({ minutes }) => minutes)).toEqual([423, 60]);
    expect(parts.map(({ atMs }) => atMs)).toEqual([Date.parse("2026-12-14T00:00:00Z") - 1, to - 1]);
  });

  test("does not drop fractions when multiple work segments share the same day", () => {
    const from = Date.parse("2026-12-13T08:00:00Z");
    const middle = from + 2.5 * M;
    const to = from + 5 * M;
    expect(
      focusMinutesByDay({
        segments: [
          { rhythm: "free", startedAt: from, anchorAt: from },
          { rhythm: "25_5", startedAt: middle, anchorAt: middle },
        ],
        from,
        to,
        timeZoneAt: () => "UTC",
      }).map(({ minutes }) => minutes),
    ).toEqual([5]);
  });
});

describe("focus time board", () => {
  const monday = Date.parse("2026-12-21") / 86_400_000;
  const wednesday = monday + 2;

  test("lists every day up to today and sums the week from Monday", () => {
    const stats = focusStatsByDay(
      [
        { day: monday - 1, minutes: 90 },
        { day: monday, minutes: 30 },
        { day: wednesday, minutes: 10 },
        { day: wednesday, minutes: 15 },
      ],
      wednesday,
      4,
    );
    expect(stats).toEqual({
      todayMinutes: 25,
      weekMinutes: 55,
      daily: [
        { day: monday - 1, minutes: 90 },
        { day: monday, minutes: 30 },
        { day: monday + 1, minutes: 0 },
        { day: wednesday, minutes: 25 },
      ],
    });
  });

  test("the week is complete even when fewer days are asked for", () => {
    expect(focusStatsFirstDay(wednesday, 1)).toBe(monday);
    expect(focusStatsFirstDay(wednesday, 7)).toBe(wednesday - 6);
    const stats = focusStatsByDay([{ day: monday, minutes: 40 }], wednesday, 1);
    expect(stats).toEqual({ todayMinutes: 0, weekMinutes: 40, daily: [{ day: wednesday, minutes: 0 }] });
  });

  test("adds fractions of a minute within a day before rounding down", () => {
    const parts = [0.1, 0.2, 0.7].map((minutes) => ({ day: wednesday, minutes }));
    expect(focusStatsByDay(parts, wednesday, 1).todayMinutes).toBe(1);
    expect(focusStatsByDay([{ day: wednesday, minutes: 1.99 }], wednesday, 1).todayMinutes).toBe(1);
  });
});
