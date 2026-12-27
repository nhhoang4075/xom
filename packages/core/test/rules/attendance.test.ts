import { describe, expect, test } from "bun:test";
import { cameOnTime, hostEarnsReward, meetupPresence } from "#src/rules/attendance.ts";

const M = 60_000;
const hour = { startsAt: 100 * M, endsAt: 160 * M };
const visit = (from: number, to: number) => ({ enteredAt: from * M, leftAt: to * M });

describe("attendance (F-CAL-06)", () => {
  test("a one-hour event needs 10 minutes in the zone", () => {
    expect(meetupPresence([visit(120, 130)], hour, true)?.presentMs).toBe(10 * M);
    expect(meetupPresence([{ enteredAt: 120 * M, leftAt: 130 * M - 1 }], hour, true)).toBeNull();
  });

  test("an event shorter than 20 minutes needs half of its duration", () => {
    const short = { startsAt: 100 * M, endsAt: 110 * M };
    expect(meetupPresence([visit(105, 110)], short, true)).not.toBeNull();
    expect(meetupPresence([visit(106, 110)], short, true)).toBeNull();
  });

  test("only time during the event counts, summed over several stays", () => {
    expect(meetupPresence([visit(90, 105)], hour, true)).toBeNull();
    expect(meetupPresence([visit(155, 200)], hour, true)).toBeNull();
    expect(meetupPresence([visit(95, 105), visit(155, 200)], hour, true)?.presentMs).toBe(10 * M);
  });

  test("overlapping or repeated visits count only their elapsed union", () => {
    expect(meetupPresence([visit(102, 108), visit(103, 109)], hour, true)).toBeNull();
    expect(meetupPresence([visit(108, 115), visit(102, 110), visit(102, 110)], hour, true)?.presentMs).toBe(
      13 * M,
    );
  });

  test("nobody there is not attendance", () => {
    expect(meetupPresence([], hour, true)).toBeNull();
  });
});

describe("punctuality (F-CAL-06)", () => {
  const onTime = (enteredAt: number, rsvpYes = true) =>
    meetupPresence([{ enteredAt, leftAt: 160 * M }], hour, rsvpYes)?.onTime;

  test("entering from 10 minutes before to 5 minutes after the start is on time", () => {
    expect(onTime(90 * M)).toBe(true);
    expect(onTime(105 * M)).toBe(true);
    expect(onTime(90 * M - 1)).toBe(false);
    expect(onTime(105 * M + 1)).toBe(false);
  });

  test("needs the answer yes", () => {
    expect(onTime(100 * M, false)).toBe(false);
  });

  test("a stay that was over 10 minutes before the start is not the first entry", () => {
    expect(meetupPresence([visit(60, 90), visit(101, 160)], hour, true)).toEqual({
      firstEnteredAt: 101 * M,
      presentMs: 59 * M,
      onTime: true,
    });
  });

  test("the first entry decides, not a later return", () => {
    expect(meetupPresence([visit(98, 101), visit(130, 160)], hour, true)).toMatchObject({
      firstEnteredAt: 98 * M,
      onTime: true,
    });
  });
});

describe("event rewards (spec/02 §3.1, §4.4)", () => {
  test("coming on time does not need the attendance threshold", () => {
    expect(meetupPresence([visit(98, 101)], hour, true)).toBeNull();
    expect(cameOnTime([visit(98, 101)], hour, true)).toBe(true);
    expect(cameOnTime([visit(98, 101)], hour, false)).toBe(false);
    expect(cameOnTime([visit(80, 101), visit(102, 160)], hour, true)).toBe(false);
    expect(cameOnTime([], hour, true)).toBe(false);
  });

  test("the host needs 5 attendees besides the host", () => {
    expect(hostEarnsReward(["a", "b", "c", "d", "e"], "host")).toBe(true);
    expect(hostEarnsReward(["host", "a", "b", "c", "d"], "host")).toBe(false);
    expect(hostEarnsReward(["host", "a", "b", "c", "d", "e"], "host")).toBe(true);
  });
});
