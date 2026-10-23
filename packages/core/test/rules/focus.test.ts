import { describe, expect, test } from "bun:test";
import {
  FOCUS_MAX_MS,
  focusAdvance,
  focusApply,
  focusMinutesByDay,
  focusNextDeadline,
  FOCUS_CHECK_INTERVAL_MS as H,
  rhythmPhaseAt,
  startFocus,
  FOCUS_CHECK_TIMEOUT_MS as T,
  treeOutcome,
  workMsBetween,
  zoneRhythmShouldStop,
} from "#src/rules/focus.ts";

const M = 60_000;

describe("máy trạng thái phiên tập trung", () => {
  test("hỏi thăm sau 60 phút, trả lời thì tiếp tục", () => {
    let s = startFocus(0);
    expect(focusNextDeadline(s)).toBe(H);
    s = focusAdvance(s, H);
    expect(s.status).toBe("checking");
    s = focusApply(s, { type: "answer", t: H + 3 * M });
    expect(s).toEqual({ status: "active", startedAt: 0, lastConfirmedAt: H + 3 * M });
  });
  test("không trả lời 10 phút: kết thúc ở lần xác nhận gần nhất", () => {
    let s = focusApply(startFocus(0), { type: "answer", t: 30 * M });
    s = focusAdvance(s, 30 * M + H + T);
    expect(s).toEqual({ status: "ended", startedAt: 0, endedAt: 30 * M, endReason: "check_missed" });
  });
  test("9 phút 59 giây vẫn còn chờ", () => {
    const s = focusAdvance(startFocus(0), H + T - 1);
    expect(s.status).toBe("checking");
  });
  test("dừng: tính tới lúc dừng", () => {
    const s = focusApply(startFocus(0), { type: "stop", t: 40 * M });
    expect(s).toEqual({ status: "ended", startedAt: 0, endedAt: 40 * M, endReason: "stopped" });
  });
  test("mất kết nối < 2 phút rồi nối lại: phiên tiếp tục", () => {
    let s = focusApply(startFocus(0), { type: "disconnect", t: 10 * M });
    s = focusApply(s, { type: "reconnect", t: 11 * M });
    expect(s.status).toBe("active");
  });
  test("mất kết nối > 2 phút: kết thúc ở lúc mất", () => {
    const s = focusAdvance(focusApply(startFocus(0), { type: "disconnect", t: 10 * M }), 12 * M);
    expect(s).toEqual({ status: "ended", startedAt: 0, endedAt: 10 * M, endReason: "disconnected" });
  });
  test("mất kết nối khi đang hỏi thăm: kết thúc ở lần xác nhận gần nhất", () => {
    let s = focusAdvance(startFocus(0), H + M);
    s = focusApply(s, { type: "disconnect", t: H + 2 * M });
    s = focusAdvance(s, H + 5 * M);
    expect(s).toEqual({ status: "ended", startedAt: 0, endedAt: 0, endReason: "disconnected" });
  });
  test("bắt đầu phiên khác: replaced", () => {
    expect(focusApply(startFocus(0), { type: "replaced", t: 5 * M })).toMatchObject({
      endReason: "replaced",
      endedAt: 5 * M,
    });
  });
  test("tối đa 12 giờ", () => {
    let s = startFocus(0);
    for (let t = H; t < FOCUS_MAX_MS; t += H) s = focusApply(s, { type: "answer", t: t + M });
    s = focusAdvance(s, FOCUS_MAX_MS + T);
    expect(s.status).toBe("ended");
    if (s.status === "ended") expect(s.endedAt).toBeLessThanOrEqual(FOCUS_MAX_MS);
  });
  test("sự kiện sau khi kết thúc không đổi gì", () => {
    const e = focusApply(startFocus(0), { type: "stop", t: M });
    expect(focusApply(e, { type: "answer", t: 2 * M })).toBe(e);
    expect(focusNextDeadline(e)).toBeNull();
  });
});

describe("nhịp", () => {
  test("pha 25/5", () => {
    expect(rhythmPhaseAt("25_5", 0, 0)).toEqual({ phase: "work", cycle: 0, phaseEndsAt: 25 * M });
    expect(rhythmPhaseAt("25_5", 0, 25 * M)).toEqual({ phase: "break", cycle: 0, phaseEndsAt: 30 * M });
    expect(rhythmPhaseAt("50_10", 0, 61 * M)).toEqual({ phase: "work", cycle: 1, phaseEndsAt: 110 * M });
    expect(rhythmPhaseAt("free", 0, 999 * M).phase).toBe("work");
  });
  test("giờ nghỉ không tính; nhập giữa chừng tính từ lúc vào", () => {
    expect(workMsBetween("25_5", 0, 0, 60 * M)).toBe(50 * M);
    expect(workMsBetween("25_5", 0, 20 * M, 35 * M)).toBe(10 * M);
    expect(workMsBetween("free", 0, 0, 7 * M)).toBe(7 * M);
    expect(workMsBetween("50_10", 0, 5 * M, 5 * M)).toBe(0);
  });
  test("phiên qua nửa đêm VN chia theo ngày", () => {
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
  test("cùng phiên, múi giờ khác thì ranh giới ngày khác", () => {
    const midnightVn = Date.parse("2026-10-17T17:00:00Z"); // 00:00 18/10 VN, 13:00 17/10 New_York
    const base = {
      rhythm: "free" as const,
      anchor: midnightVn - 30 * M,
      from: midnightVn - 30 * M,
      to: midnightVn + 20 * M,
    };
    expect(focusMinutesByDay({ ...base, tz: "America/New_York" }).map((x) => x.minutes)).toEqual([50]);
    expect(focusMinutesByDay({ ...base, tz: "UTC" }).map((x) => x.minutes)).toEqual([50]);
    // 04:00Z = 00:00 EDT ngày 18/10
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
  test("phiên qua ngày 25 giờ ở New_York: tách đúng tại 00:00 địa phương", () => {
    // 01/11/2026 00:00 EDT = 04:00Z; ngày dài 25 giờ nên 00:00 ngày kế là 05:00Z hôm sau
    const from = Date.parse("2026-11-02T04:30:00Z"); // 23:30 EST 01/11
    const r = focusMinutesByDay({
      rhythm: "free",
      anchor: from,
      from,
      to: from + 60 * M,
      tz: "America/New_York",
    });
    expect(r.map((x) => x.minutes)).toEqual([30, 30]);
  });
  test("nhịp chung tự dừng", () => {
    expect(zoneRhythmShouldStop({ startedAt: 0, now: M, participantsInZone: 0 })).toBe(true);
    expect(zoneRhythmShouldStop({ startedAt: 0, now: M, participantsInZone: 2 })).toBe(false);
    expect(zoneRhythmShouldStop({ startedAt: 0, now: 8 * 60 * M, participantsInZone: 2 })).toBe(true);
  });
});

test("cây trong vườn", () => {
  expect(treeOutcome("stopped", 25)).toBe("grown");
  expect(treeOutcome("stopped", 24)).toBe("wilted");
  expect(treeOutcome("check_missed", 90)).toBe("wilted");
  expect(treeOutcome("disconnected", 10)).toBeNull();
  expect(treeOutcome("disconnected", 30)).toBe("grown");
  expect(treeOutcome("replaced", 5)).toBeNull();
});
